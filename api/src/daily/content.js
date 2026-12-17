// Daily content lives in files so it can be written and reviewed like code:
//   content/prompts.json        the prompt bank (answers, other names, typos, starting counts)
//   content/dailies/<day>.json  which 5 prompts run on a day, each labelled herd or stray
//   content/blocked-words.txt   words that must never appear in a prompt or answer
import { readFile, readdir } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { addDays, isDay } from './clock.js'
import { normalize, singular } from './text.js'

export const CONTENT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../content')
export const PROMPTS_PER_DAY = 5
export const MIN_PER_LABEL = 2
export const RECENT_DAYS = 30 // a prompt can't run again within this many days

export async function readBank() {
  const raw = JSON.parse(await readFile(path.join(CONTENT_DIR, 'prompts.json'), 'utf8'))
  return raw.prompts
}

export async function readDaily(day) {
  const file = path.join(CONTENT_DIR, 'dailies', `${day}.json`)
  return JSON.parse(await readFile(file, 'utf8'))
}

export async function listDailyFiles() {
  const files = await readdir(path.join(CONTENT_DIR, 'dailies')).catch(() => [])
  return files.filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).map((f) => f.slice(0, 10)).sort()
}

async function readBlocked() {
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

/**
 * Checks a day's file against the bank. `lastRun` maps prompt id -> the most
 * recent other day it ran (from the database and the other day files).
 */
export async function checkDaily(day, { bank, lastRun = new Map() } = {}) {
  bank ??= await readBank()
  const blocked = await readBlocked()
  const problems = []
  let daily
  try {
    daily = await readDaily(day)
  } catch (err) {
    return { daily: null, problems: [`${day}: can't read content/dailies/${day}.json (${err.message})`] }
  }
  if (daily.day !== day) problems.push(`${day}: file says "day": "${daily.day}"`)
  const picks = daily.prompts ?? []
  if (picks.length !== PROMPTS_PER_DAY) problems.push(`${day}: has ${picks.length} prompts, needs ${PROMPTS_PER_DAY}`)

  const byId = new Map(bank.map((p) => [p.id, p]))
  for (const label of ['herd', 'stray']) {
    const n = picks.filter((p) => p.label === label).length
    if (n < MIN_PER_LABEL) problems.push(`${day}: only ${n} ${label} prompt(s), needs at least ${MIN_PER_LABEL}`)
  }
  const ids = new Set()
  for (const pick of picks) {
    if (ids.has(pick.id)) problems.push(`${day}: "${pick.id}" is used twice`)
    ids.add(pick.id)
    if (pick.label !== 'herd' && pick.label !== 'stray') problems.push(`${day}: "${pick.id}" needs label "herd" or "stray"`)
    const prompt = byId.get(pick.id)
    if (!prompt) {
      problems.push(`${day}: "${pick.id}" is not in prompts.json`)
      continue
    }
    problems.push(...checkPrompt(prompt, blocked))
    const last = lastRun.get(pick.id)
    if (last && last > addDays(day, -RECENT_DAYS) && last < addDays(day, RECENT_DAYS)) {
      problems.push(`${day}: "${pick.id}" also runs on ${last} (needs ${RECENT_DAYS} days apart)`)
    }
  }
  return { daily, problems }
}

// The checks a person has to do; printed by `npm run daily check`.
export const MANUAL_CHECKS = [
  'Each prompt is clear and fits its label',
  'Obvious answers are all on the list',
  'No rude words or private people\'s names',
  "You've played it once on a phone (npm run daily preview <day>)",
]

/** Writes the bank into the database. Counts already in the database are kept. */
export async function syncBank(client, bank) {
  for (const p of bank) {
    await client.query(
      `INSERT INTO prompts (id, text) VALUES ($1, $2) ON CONFLICT (id) DO UPDATE SET text = EXCLUDED.text`,
      [p.id, p.text],
    )
    const ids = new Map()
    for (const a of p.answers) {
      // a new answer gets its starting count; an existing one keeps what plays added
      const { rows } = await client.query(
        `INSERT INTO answers (prompt_id, name, count) VALUES ($1, $2, $3)
         ON CONFLICT (prompt_id, name) DO UPDATE SET name = EXCLUDED.name
         RETURNING id`,
        [p.id, a.name, Math.max(1, a.count | 0)],
      )
      ids.set(a.name, rows[0].id)
    }
    await client.query('DELETE FROM answer_spellings WHERE prompt_id = $1', [p.id])
    const unique = new Map()
    for (const s of spellingsOf(p)) if (s.spelling && !unique.has(s.spelling)) unique.set(s.spelling, s)
    for (const s of unique.values()) {
      await client.query(
        'INSERT INTO answer_spellings (prompt_id, spelling, answer_id, kind) VALUES ($1, $2, $3, $4)',
        [p.id, s.spelling, ids.get(s.answer), s.kind],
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

/** prompt id -> days it runs, from the database and the day files. */
export async function runDays(client) {
  const runs = new Map()
  const add = (id, day) => runs.set(id, [...(runs.get(id) ?? []), day])
  if (client) {
    const { rows } = await client.query('SELECT prompt_id, day FROM daily_prompts')
    for (const r of rows) add(r.prompt_id, r.day)
  }
  for (const day of await listDailyFiles()) {
    const d = await readDaily(day).catch(() => null)
    for (const p of d?.prompts ?? []) if (!(runs.get(p.id) ?? []).includes(day)) add(p.id, day)
  }
  return runs
}

// Nearest other day each prompt runs, for checkDaily's "not run recently" rule.
export function lastRunFor(day, runs) {
  const nearest = new Map()
  for (const [id, days] of runs) {
    const others = days.filter((d) => d !== day)
    if (!others.length) continue
    others.sort((a, b) => Math.abs(Date.parse(a) - Date.parse(day)) - Math.abs(Date.parse(b) - Date.parse(day)))
    nearest.set(id, others[0])
  }
  return nearest
}

export { isDay }
