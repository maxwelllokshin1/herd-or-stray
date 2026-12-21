// Daily content lives in files so it can be written and reviewed like code:
//   content/prompts.json        the prompt bank: each prompt is labelled herd or
//                               stray and has its answers, other names, typos and
//                               starting counts
//   content/blocked-words.txt   words that must never appear in a prompt or answer
// The server picks each day's 5 prompts from the bank by itself (see planDays).
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomInt } from 'node:crypto'
import { addDays } from './clock.js'
import { normalize, singular } from './text.js'

export const CONTENT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../content')
export const PROMPTS_PER_DAY = 5
export const MIN_PER_LABEL = 2
export const PLAN_AHEAD_DAYS = 7 // keep a week scheduled
export const LEVELS = ['easy', 'medium', 'hard']
// Each day (and each Unlimited round) gets harder as it goes.
export const DAY_LEVELS = ['easy', 'medium', 'hard', 'hard', 'hard']

export async function readBank() {
  const raw = JSON.parse(await readFile(path.join(CONTENT_DIR, 'prompts.json'), 'utf8'))
  return raw.prompts
}

export async function readBlocked() {
  const text = await readFile(path.join(CONTENT_DIR, 'blocked-words.txt'), 'utf8').catch(() => '')
  return text
    .split('\n')
    .map((l) => normalize(l.replace(/#.*/, '')))
    .filter(Boolean)
}

// Every spelling a prompt accepts, cleaned: [{ spelling, answer, kind }]
export function spellingsOf(prompt) {
  const out = []
  for (const a of prompt.answers) {
    out.push({ spelling: normalize(a.name), answer: a.name, kind: 'name' })
    for (const s of a.aliases ?? []) out.push({ spelling: normalize(s), answer: a.name, kind: 'alias' })
    for (const s of a.typos ?? []) out.push({ spelling: normalize(s), answer: a.name, kind: 'typo' })
  }
  return out
}

/** Problems with one prompt in the bank (empty list = fine). */
export function checkPrompt(prompt, blocked) {
  const problems = []
  const where = `prompt "${prompt.id}"`
  if (!prompt.text?.trim()) problems.push(`${where}: has no text`)
  if (prompt.label !== 'herd' && prompt.label !== 'stray') problems.push(`${where}: needs "label": "herd" or "stray"`)
  if (!LEVELS.includes(prompt.level)) problems.push(`${where}: needs "level": "easy", "medium" or "hard"`)
  if (!prompt.answers?.length) return [...problems, `${where}: has no answers`]

  for (const a of prompt.answers) {
    if (!Number.isInteger(a.count) || a.count < 1) problems.push(`${where}: "${a.name}" needs a starting count of at least 1`)
  }

  // no spelling (or its plural) may point to two different answers
  const seen = new Map()
  for (const s of spellingsOf(prompt)) {
    if (!s.spelling) {
      problems.push(`${where}: "${s.answer}" has an empty spelling`)
      continue
    }
    const keys = s.kind === 'typo' ? [s.spelling] : [s.spelling, singular(s.spelling)]
    for (const key of keys) {
      const other = seen.get(key)
      if (other && other !== s.answer) problems.push(`${where}: "${key}" points to both "${other}" and "${s.answer}"`)
      seen.set(key, s.answer)
    }
  }
  for (const term of prompt.broad ?? []) {
    const t = normalize(term)
    const hit = seen.get(t) ?? seen.get(singular(t))
    if (hit) problems.push(`${where}: "${term}" is listed as too broad but also accepted for "${hit}"`)
  }

  // rude words, as whole words, anywhere in the prompt or its answers
  const texts = [prompt.text, ...spellingsOf(prompt).map((s) => s.spelling), ...(prompt.broad ?? [])]
  for (const t of texts) {
    const words = ` ${normalize(t)} `
    for (const b of blocked) if (words.includes(` ${b} `)) problems.push(`${where}: "${t}" contains blocked word "${b}"`)
  }
  return problems
}

// The checks a person has to do; printed by `npm run daily check`.
export const MANUAL_CHECKS = [
  'Each prompt is clear and fits its label',
  'Obvious answers are all on the list',
  'No rude words or private people\'s names',
  "You've played it once on a phone (npm run daily -- preview <day>)",
]

/** Writes the bank into the database. Counts already in the database are kept. */
export async function syncBank(client, bank) {
  for (const p of bank) {
    await client.query(
      `INSERT INTO prompts (id, text, label, level) VALUES ($1, $2, $3, $4)
       ON CONFLICT (id) DO UPDATE SET text = EXCLUDED.text, label = EXCLUDED.label, level = EXCLUDED.level`,
      [p.id, p.text, p.label, p.level],
    )
    // one statement per prompt, not per answer: the bank has tens of thousands of them
    const answers = new Map()
    for (const a of p.answers) if (!answers.has(a.name)) answers.set(a.name, Math.max(1, a.count | 0))
    const ids = new Map()
    if (answers.size) {
      // a new answer gets its starting count; an existing one keeps what plays added
      const { rows } = await client.query(
        `INSERT INTO answers (prompt_id, name, count)
         SELECT $1, name, count FROM unnest($2::text[], $3::int[]) AS t(name, count)
         ON CONFLICT (prompt_id, name) DO UPDATE SET source = 'bank'
         RETURNING id, name`,
        [p.id, [...answers.keys()], [...answers.values()]],
      )
      for (const r of rows) ids.set(r.name, r.id)
    }
    // spellings learned from players (and from the old AI referee) are kept;
    // the file wins where they clash
    await client.query(`DELETE FROM answer_spellings WHERE prompt_id = $1 AND kind IN ('name', 'alias', 'typo')`, [p.id])
    const unique = new Map()
    for (const s of spellingsOf(p)) if (s.spelling && !unique.has(s.spelling)) unique.set(s.spelling, s)
    if (unique.size) {
      const list = [...unique.values()]
      await client.query(
        `INSERT INTO answer_spellings (prompt_id, spelling, answer_id, kind)
         SELECT $1, spelling, answer_id, kind FROM unnest($2::text[], $3::int[], $4::text[]) AS t(spelling, answer_id, kind)
         ON CONFLICT (prompt_id, spelling) DO UPDATE SET answer_id = EXCLUDED.answer_id, kind = EXCLUDED.kind`,
        [p.id, list.map((s) => s.spelling), list.map((s) => ids.get(s.answer)), list.map((s) => s.kind)],
      )
    }
    await client.query('DELETE FROM broad_terms WHERE prompt_id = $1', [p.id])
    for (const term of new Set((p.broad ?? []).map(normalize).filter(Boolean))) {
      await client.query('INSERT INTO broad_terms (prompt_id, term) VALUES ($1, $2)', [p.id, term])
    }
  }
}

/** Schedules (or re-schedules) a day. Refuses once the day is live. */
export async function scheduleDay(client, daily) {
  const { rows } = await client.query('SELECT status FROM dailies WHERE day = $1 FOR UPDATE', [daily.day])
  if (rows[0] && rows[0].status !== 'scheduled') return { ok: false, reason: `${daily.day} is already ${rows[0].status}` }
  await client.query(`INSERT INTO dailies (day) VALUES ($1) ON CONFLICT (day) DO NOTHING`, [daily.day])
  await client.query('DELETE FROM daily_prompts WHERE day = $1', [daily.day])
  for (const [i, pick] of daily.prompts.entries()) {
    await client.query('INSERT INTO daily_prompts (day, position, prompt_id, label) VALUES ($1, $2, $3, $4)', [
      daily.day,
      i + 1,
      pick.id,
      pick.label,
    ])
  }
  return { ok: true }
}

/** prompt id -> the days it runs (past and scheduled), from the database. */
export async function runDays(client) {
  const runs = new Map()
  const { rows } = await client.query('SELECT prompt_id, day FROM daily_prompts ORDER BY day')
  for (const r of rows) runs.set(r.prompt_id, [...(runs.get(r.prompt_id) ?? []), r.day])
  return runs
}

const shuffle = (list) => {
  const a = [...list]
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1)
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/**
 * Picks 5 prompts for a day: 2 or 3 Herd, the rest Stray, going from easy to
 * hard (DAY_LEVELS). Within a slot, prompts that have never run go first, then
 * the ones furthest from any day they run. If no prompt of a slot's level is
 * left, the nearest level stands in.
 */
export function pickFor(day, usable, runs) {
  const distance = (id) => {
    const days = runs.get(id) ?? []
    if (!days.length) return Infinity
    return Math.min(...days.map((d) => Math.abs(Date.parse(d) - Date.parse(day)) / 86_400_000))
  }
  const rank = (p) => LEVELS.indexOf(p.level ?? 'medium')
  const herdCount = randomInt(2) ? 3 : 2
  const labels = shuffle(DAY_LEVELS.map((_, i) => (i < herdCount ? 'herd' : 'stray')))
  const taken = new Set()
  const picks = []
  for (const [i, level] of DAY_LEVELS.entries()) {
    const want = LEVELS.indexOf(level)
    const best = shuffle(usable.filter((p) => p.label === labels[i] && !taken.has(p.id)))
      .map((p) => ({ p, off: Math.abs(rank(p) - want), gap: Math.min(distance(p.id), 1e6) }))
      .sort((a, b) => a.off - b.off || b.gap - a.gap)[0] // stable: ties stay shuffled
    if (!best) return null
    taken.add(best.p.id)
    picks.push({ id: best.p.id, label: labels[i], level: best.p.level ?? 'medium' })
  }
  // a stand-in from another level still goes in difficulty order
  picks.sort((a, b) => rank(a) - rank(b))
  return { day, prompts: picks }
}

/**
 * Makes sure today and the next PLAN_AHEAD_DAYS days have a daily. Scheduled
 * (not yet live) days that use a prompt no longer in the bank, or one that now
 * fails its checks, are picked again (with redo, every scheduled day is).
 * Returns what it did.
 */
export async function planDays(client, bank, today, ahead = PLAN_AHEAD_DAYS, { redo = false } = {}) {
  const blocked = await readBlocked()
  // only prompts that pass their checks and are loaded (npm run daily -- sync)
  const { rows: loaded } = await client.query('SELECT id FROM prompts')
  const inDb = new Set(loaded.map((r) => r.id))
  const usable = bank.filter((p) => inDb.has(p.id) && checkPrompt(p, blocked).length === 0)
  const labelOf = new Map(usable.map((p) => [p.id, p.label]))
  const runs = await runDays(client)
  const log = []
  for (let i = 0; i <= ahead; i++) {
    const day = addDays(today, i)
    const { rows } = await client.query(
      `SELECT d.status, array_agg(dp.prompt_id) AS ids, array_agg(dp.label) AS labels FROM dailies d
       LEFT JOIN daily_prompts dp ON dp.day = d.day WHERE d.day = $1 GROUP BY d.status`,
      [day],
    )
    const existing = rows[0]
    if (existing && existing.status !== 'scheduled') continue
    if (!redo && existing && existing.ids.every((id, k) => id && labelOf.get(id) === existing.labels[k])) continue
    // forget this day's old picks before choosing again
    for (const id of existing?.ids ?? []) runs.set(id, (runs.get(id) ?? []).filter((d) => d !== day))
    const daily = pickFor(day, usable, runs)
    if (!daily) {
      log.push(`can't plan ${day}: the bank needs at least ${MIN_PER_LABEL} usable herd and stray prompts`)
      continue
    }
    await scheduleDay(client, daily)
    for (const p of daily.prompts) runs.set(p.id, [...(runs.get(p.id) ?? []), day])
    log.push(`planned ${day}: ${daily.prompts.map((p) => `${p.id} (${p.label})`).join(', ')}`)
  }
  return log
}
