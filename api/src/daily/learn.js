// Learning new answers from what players type.
//
// Every guess a player types on a question is kept in that question's `tries`
// array (play_answers.tries for the daily, unlimited_questions.tries for
// Unlimited). Once an hour (and with `npm run daily -- learn`):
//
//   1. every try the answer list doesn't know yet ('not_listed') is collected
//   2. its spelling is fixed the same way guesses are: cleaned with normalize(),
//      made singular, then grouped with its near-misses using the same edit
//      distance and slack as the matcher ("pengiun" joins "penguin")
//   3. only TRUSTED players count: ones who have played on at least
//      LEARN.trustDays different days, or answered LEARN.trustAnswers questions.
//      A made-up player id (clearing the browser, or a script) is worth nothing
//      until it has come back on another day.
//   4. a group becomes a new answer when enough trusted players tried it: at
//      least LEARN.minPlayers, and at least LEARN.minShare of the trusted
//      players who typed anything on that question (so a busy question needs
//      more than 3 people to agree). Its starting count is the number of players
//      who tried it (x LEARN.tryWeight), the same as if they had each locked it
//      in. From then on it grows like any other answer.
//   5. the group's most common spelling is the answer's name; its other
//      spellings become typos, so they get "Did you mean ...?"
//   6. nothing rude: content/blocked-words.txt and content/blocked-learn.txt
//   7. never something you removed with `npm run daily -- unlearn`
//
// Learned answers are stored with answers.source = 'learned', learned_at and
// learned_players, and spellings of kind 'learned' / 'learned_typo'. Each new
// one is listed in the daily Discord report with the command that removes it.
// Syncing prompts.json keeps them. Adding the same name to prompts.json turns
// it into a normal bank answer (its count stays).
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { pool, withTx } from '../db.js'
import { recordError } from '../ops/errors.js'
import { DAILY_TZ } from './clock.js'
import { readBlocked } from './content.js'
import { rulesFor } from './kinds.js'
import { distance, makeMatcher, normalize, singular, slack } from './text.js'
import { announceLearned } from '../ops/updates.js'

export const LEARN = {
  minPlayers: 3, // different trusted players who must try the same thing
  minShare: 0.02, // ...and at least this share of the trusted players on that question
  trustDays: 2, // a player is trusted after playing on this many different days
  trustAnswers: 30, // ...or answering this many questions
  tryWeight: 1, // starting count per player who tried it
  lookbackDays: 90, // only recent tries count
  maxWords: 4, // longer guesses are sentences, not answers
  maxTriesKept: 20, // per question, so nobody can fill the database
}
const LOCK_ID = 51_311 // only one server learns at a time (pg advisory lock)

/**
 * Groups cleaned guesses with their near-misses. Pure, so it's unit tested.
 * guesses: [{ key, raw, player }] where key = singular(normalize(raw))
 * Returns [{ key, players: Set, keys: Map(key -> players), raws: Map(raw -> n) }],
 * the most-tried key of each group as its head.
 */
export function clusterGuesses(guesses) {
  const byKey = new Map()
  for (const g of guesses) {
    const e = byKey.get(g.key) ?? { key: g.key, players: new Set(), raws: new Map() }
    e.players.add(g.player)
    e.raws.set(g.raw, (e.raws.get(g.raw) ?? 0) + 1)
    byKey.set(g.key, e)
  }
  const groups = [...byKey.values()].sort((a, b) => b.players.size - a.players.size || a.key.localeCompare(b.key))
  const clusters = []
  for (const e of groups) {
    const home = clusters.find((c) => {
      const max = slack(c.key)
      return max > 0 && c.key[0] === e.key[0] && distance(e.key, c.key, max) <= max
    })
    if (home) {
      for (const p of e.players) home.players.add(p)
      home.keys.set(e.key, e.players.size)
      for (const [raw, n] of e.raws) home.raws.set(raw, (home.raws.get(raw) ?? 0) + n)
    } else {
      clusters.push({ key: e.key, players: new Set(e.players), keys: new Map([[e.key, e.players.size]]), raws: new Map(e.raws) })
    }
  }
  return clusters
}

/** "  peanut   BUTTER " -> "Peanut butter", from the way most players typed the head spelling. */
export function displayName(cluster) {
  const best = [...cluster.raws]
    .filter(([raw]) => normalize(raw) === cluster.key || singular(normalize(raw)) === cluster.key)
    .sort((a, b) => (normalize(b[0]) === cluster.key) - (normalize(a[0]) === cluster.key) || b[1] - a[1])[0]?.[0]
  const text = String(best ?? cluster.key).replace(/\s+/g, ' ').trim()
  const lower = text === text.toUpperCase() ? text.toLowerCase() : text
  return lower.charAt(0).toUpperCase() + lower.slice(1)
}

/** How many trusted players must agree, when `players` trusted players typed something on the question. */
export function needed(players) {
  return Math.max(LEARN.minPlayers, Math.ceil(players * LEARN.minShare))
}

/**
 * Words a learned answer may never contain: blocked-words.txt (also checked on
 * the question bank) plus blocked-learn.txt. A line ending in * matches inside
 * other words too ("fuck*" catches "fuckface").
 */
export async function readLearnBlocked() {
  const file = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../content/blocked-learn.txt')
  const lines = (await readFile(file, 'utf8').catch(() => '')).split('\n').map((l) => l.replace(/#.*/, '').trim()).filter(Boolean)
  return {
    words: [...(await readBlocked()), ...lines.filter((l) => !l.endsWith('*')).map(normalize)].filter(Boolean),
    roots: lines.filter((l) => l.endsWith('*')).map((l) => normalize(l.slice(0, -1)).replace(/ /g, '')).filter(Boolean),
  }
}

// a guess that could be an answer: a few real words, nothing rude
export function usable(key, blocked) {
  if (key.length < 2 || key.length > 40 || !/[a-z]/.test(key)) return false
  return key.split(' ').length <= LEARN.maxWords && !rude(key, blocked)
}

/** Has a blocked word in it (see readLearnBlocked). */
export function rude(key, blocked) {
  const words = ` ${key} `
  const squashed = key.replace(/ /g, '')
  return blocked.words.some((b) => words.includes(` ${b} `)) || blocked.roots.some((r) => squashed.includes(r))
}

// players who have come back on another day, or answered plenty of questions
async function trustedAmong(c, players) {
  const { rows } = await c.query(
    `WITH days AS (
       SELECT player_id, day FROM plays WHERE NOT preview AND player_id = ANY($1)
       UNION
       SELECT player_id, (created_at AT TIME ZONE $2)::date FROM unlimited_rounds WHERE player_id = ANY($1)),
     answered AS (
       SELECT pl.player_id, count(*) AS n FROM play_answers pa JOIN plays pl ON pl.id = pa.play_id
       WHERE NOT pl.preview AND pa.answer_id IS NOT NULL AND pl.player_id = ANY($1) GROUP BY 1
       UNION ALL
       SELECT ur.player_id, count(*) FROM unlimited_questions uq JOIN unlimited_rounds ur ON ur.id = uq.round_id
       WHERE uq.answer_id IS NOT NULL AND ur.player_id = ANY($1) GROUP BY 1)
     SELECT player_id FROM days GROUP BY player_id HAVING count(DISTINCT day) >= $3
     UNION
     SELECT player_id FROM answered GROUP BY player_id HAVING sum(n) >= $4`,
    [players, DAILY_TZ, LEARN.trustDays, LEARN.trustAnswers],
  )
  return new Set(rows.map((r) => r.player_id))
}

/** Looks for new answers. dryRun: only report what would be added. Returns log lines. */
export async function learnAnswers({ dryRun = false } = {}) {
  const blocked = await readLearnBlocked()
  return withTx(async (c) => {
    const { rows: lock } = await c.query('SELECT pg_try_advisory_xact_lock($1) AS ok', [LOCK_ID])
    if (!lock[0].ok) return []
    const { rows } = await c.query(
      `SELECT dp.prompt_id, pl.player_id AS player, t.try AS raw
       FROM play_answers pa
       JOIN plays pl ON pl.id = pa.play_id
       JOIN daily_prompts dp ON dp.day = pl.day AND dp.position = pa.position
       CROSS JOIN unnest(pa.tries) AS t(try)
       WHERE NOT pl.preview AND pl.started_at > now() - make_interval(days => $1)
       UNION ALL
       SELECT uq.prompt_id, ur.player_id, t.try
       FROM unlimited_questions uq
       JOIN unlimited_rounds ur ON ur.id = uq.round_id
       CROSS JOIN unnest(uq.tries) AS t(try)
       WHERE ur.created_at > now() - make_interval(days => $1)`,
      [LEARN.lookbackDays],
    )
    const trusted = await trustedAmong(c, [...new Set(rows.map((r) => r.player))])
    const byPrompt = new Map()
    for (const r of rows) {
      if (trusted.has(r.player)) byPrompt.set(r.prompt_id, [...(byPrompt.get(r.prompt_id) ?? []), r])
    }
    const { rows: gone } = await c.query('SELECT prompt_id, spelling FROM unlearned')
    const removed = new Set(gone.map((r) => `${r.prompt_id}|${r.spelling}`))

    const log = []
    for (const [promptId, tries] of byPrompt) {
      const spellings = await c.query('SELECT spelling, answer_id AS "answerId", kind FROM answer_spellings WHERE prompt_id = $1', [promptId])
      const broad = await c.query('SELECT term FROM broad_terms WHERE prompt_id = $1', [promptId])
      const match = makeMatcher(spellings.rows, broad.rows.map((r) => r.term), rulesFor(promptId))
      const unknown = []
      for (const t of tries) {
        const m = match(t.raw)
        if (m.result !== 'not_listed') continue // already an answer, too broad, or empty
        const key = singular(m.text)
        if (removed.has(`${promptId}|${key}`) || removed.has(`${promptId}|${m.text}`)) continue // you unlearned it
        if (usable(key, blocked)) unknown.push({ key, raw: t.raw, player: t.player })
      }
      const bar = needed(new Set(tries.map((t) => t.player)).size)
      for (const cl of clusterGuesses(unknown)) {
        if (cl.players.size < bar) continue
        const name = displayName(cl)
        const count = Math.max(1, Math.round(cl.players.size * LEARN.tryWeight))
        log.push(`${dryRun ? 'would learn' : 'learned'} "${name}" for ${promptId} (${cl.players.size} players, count ${count})`)
        if (dryRun) continue
        const { rows: added } = await c.query(
          `INSERT INTO answers (prompt_id, name, count, source, learned_at, learned_players) VALUES ($1, $2, $3, 'learned', now(), $4)
           ON CONFLICT (prompt_id, name) DO NOTHING RETURNING id`,
          [promptId, name, count, cl.players.size],
        )
        if (!added[0]) continue
        for (const key of cl.keys.keys()) {
          await c.query(
            `INSERT INTO answer_spellings (prompt_id, spelling, answer_id, kind) VALUES ($1, $2, $3, $4)
             ON CONFLICT (prompt_id, spelling) DO NOTHING`,
            [promptId, key, added[0].id, key === cl.key ? 'learned' : 'learned_typo'],
          )
        }
      }
    }
    return log
  })
}

/** Runs learnAnswers now and every hour, logging what it adds. */
export function startLearning() {
  const run = () => {
    const since = new Date(Date.now() - 1000)
    return learnAnswers()
      .then(async (log) => {
        log.forEach((l) => console.log(`[learn] ${l}`))
        if (log.length) await announceLearned(since) // 🧠 to Discord
      })
      .catch((err) => recordError({ kind: 'Learning failed', place: 'answer learning (every hour)', err }))
  }
  run()
  return setInterval(run, 60 * 60_000)
}

/** Learned answers from the last `days` days, newest first. */
export async function listLearned(days = 7) {
  const { rows } = await pool.query(
    `SELECT a.prompt_id, p.text, a.name, a.learned_players AS players, a.count, a.learned_at
     FROM answers a JOIN prompts p ON p.id = a.prompt_id
     WHERE a.source = 'learned' AND a.learned_at > now() - make_interval(days => $1)
     ORDER BY a.learned_at DESC`,
    [days],
  )
  return rows
}

/** The shell command that removes a learned answer (only [a-z0-9 ] after normalize, so it's safe to paste). */
export const unlearnCommand = (promptId, name) => `./deploy/unlearn.sh ${promptId} "${normalize(name)}"`

/**
 * Removes a learned answer, and makes sure it's never learned again. Players
 * who already locked it in keep their points; their pick just no longer points
 * at an answer. Answers from prompts.json are refused: remove those there.
 */
export async function unlearnAnswer(promptId, text) {
  return withTx(async (c) => {
    const keys = [normalize(text), singular(normalize(text))]
    const { rows } = await c.query(
      `SELECT DISTINCT a.id, a.name, a.source FROM answers a
       LEFT JOIN answer_spellings s ON s.answer_id = a.id
       WHERE a.prompt_id = $1 AND (s.spelling = ANY($2) OR lower(a.name) = lower($3))`,
      [promptId, keys, text.trim()],
    )
    if (!rows.length) throw new Error(`No answer "${text}" on question ${promptId}`)
    if (rows.length > 1) throw new Error(`"${text}" matches ${rows.map((r) => r.name).join(', ')}: use the exact name`)
    const a = rows[0]
    if (a.source !== 'learned') throw new Error(`"${a.name}" comes from api/content/prompts.json: remove it there instead`)
    await c.query(
      `INSERT INTO unlearned (prompt_id, spelling)
       SELECT $1, spelling FROM answer_spellings WHERE answer_id = $2
       UNION SELECT $1, unnest($3::text[])
       ON CONFLICT DO NOTHING`,
      [promptId, a.id, keys],
    )
    await c.query('UPDATE play_answers SET answer_id = NULL WHERE answer_id = $1', [a.id])
    await c.query('UPDATE unlimited_questions SET answer_id = NULL WHERE answer_id = $1', [a.id])
    await c.query('DELETE FROM answers WHERE id = $1', [a.id])
    return `removed "${a.name}" from ${promptId}; it won't be learned again`
  })
}
