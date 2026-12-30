// What becomes of refused guesses, and the one number to watch: how many good
// guesses get refused, per question.
//
// "Good" means the list takes it now, whether straight away or with a "Did you
// mean ...?": a list that has grown since shows what it was missing.
import { pool } from '../db.js'
import { readRetired } from '../daily/content.js'
import { matcherFor } from '../daily/guess.js'
import { canLookUp, lookUp } from '../daily/lookup.js'
import { SUGGEST_VIA } from '../daily/text.js'

export const RATE_DAYS = 14

// one daily player trying the same thing twice counts once
const REFUSED = `
  SELECT m.prompt_id, m.normalized, max(m.input) AS input, count(DISTINCT coalesce('p' || m.play_id, 'm' || m.id))::int AS times
  FROM misses m WHERE m.created_at > now() - make_interval(days => $1) AND m.prompt_id <> ALL($2)
    AND EXISTS (SELECT 1 FROM prompts p WHERE p.id = m.prompt_id)
  GROUP BY 1, 2`

/** Which pile a refused guess goes in, from what the list says to it now. Pure. */
export function pileOf(m, verdict, checkable) {
  if (m.result === 'too_broad') return 'too broad'
  if (m.result === 'match') return SUGGEST_VIA.has(m.via) ? 'spelling (asks "Did you mean?" now)' : verdict === 'new' ? 'was missing (added)' : 'counts now'
  if (verdict === 'invalid') return 'wrong, as far as Wikidata knows'
  return checkable ? 'not checked yet' : 'for you to decide'
}

/** The most refused guesses, each in a pile. check: look the unknown ones up first (slowly). */
export async function sortRejects({ limit = 200, days = 90, check = false } = {}) {
  const { rows } = await pool.query(`${REFUSED} ORDER BY times DESC, 1, 2 LIMIT $3`, [days, [...(await readRetired())], limit])
  const out = []
  for (const [promptId, list] of Map.groupBy(rows, (r) => r.prompt_id)) {
    let match = await matcherFor(pool, promptId)
    if (check && canLookUp(promptId)) {
      for (const r of list) {
        if (match(r.input).result !== 'not_listed') continue
        await lookUp(promptId, r.input, match, { waitMs: 20_000 })
        await new Promise((done) => setTimeout(done, 700)) // (Wikidata is shared: no rush)
      }
      match = await matcherFor(pool, promptId)
    }
    const { rows: said } = await pool.query('SELECT normalized, verdict FROM judgements WHERE prompt_id = $1', [promptId])
    const verdicts = new Map(said.map((v) => [v.normalized, v.verdict]))
    for (const r of list) {
      const m = match(r.input)
      const verdict = verdicts.get(r.normalized) ?? verdicts.get(r.normalized.replace(/s$/, ''))
      out.push({ ...r, pile: pileOf(m, verdict, canLookUp(promptId)) })
    }
  }
  return out.sort((a, b) => b.times - a.times)
}

/** accepted and refused (good) guesses -> the share refused. Pure. */
export const rateOf = (good, accepted) => (good + accepted ? good / (good + accepted) : 0)

let cached = null
/** { rate, good, accepted, worst: [{ prompt, question, rate, good, accepted }] }, worked out once an hour. */
export async function rejectRates({ days = RATE_DAYS, now = Date.now() } = {}) {
  if (cached && now - cached.at < 60 * 60_000) return cached.rates
  const { rows: refused } = await pool.query(REFUSED, [days, [...(await readRetired())]])
  const { rows: taken } = await pool.query(
    `SELECT prompt_id, count(*)::int AS n FROM (
       SELECT dp.prompt_id FROM play_answers pa JOIN plays pl ON pl.id = pa.play_id
         JOIN daily_prompts dp ON dp.day = pl.day AND dp.position = pa.position
         WHERE NOT pl.preview AND pa.answer_id IS NOT NULL AND pa.locked_at > now() - make_interval(days => $1)
       UNION ALL
       SELECT prompt_id FROM unlimited_questions WHERE answer_id IS NOT NULL AND locked_at > now() - make_interval(days => $1)) x
     GROUP BY 1`,
    [days],
  )
  const accepted = new Map(taken.map((r) => [r.prompt_id, r.n]))
  const { rows: texts } = await pool.query('SELECT id, text FROM prompts WHERE id = ANY($1)', [[...new Set(refused.map((r) => r.prompt_id))]])
  const text = new Map(texts.map((r) => [r.id, r.text]))
  const worst = []
  for (const [prompt, list] of Map.groupBy(refused, (r) => r.prompt_id)) {
    const match = await matcherFor(pool, prompt)
    const good = list.reduce((t, r) => t + (match(r.normalized).result === 'match' ? r.times : 0), 0)
    const n = accepted.get(prompt) ?? 0
    if (good) worst.push({ prompt, question: text.get(prompt), good, accepted: n, rate: rateOf(good, n) })
  }
  const good = worst.reduce((t, w) => t + w.good, 0)
  const all = [...accepted.values()].reduce((t, n) => t + n, 0)
  // (one bad guess on a question played once isn't a trend)
  worst.sort((a, b) => (b.good >= 3) - (a.good >= 3) || b.rate - a.rate || b.good - a.good)
  const rates = { days, rate: rateOf(good, all), good, accepted: all, worst: worst.slice(0, 8) }
  cached = { at: now, rates }
  return rates
}
