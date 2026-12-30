// The free live check: a guess the list doesn't have is looked up on Wikidata
// while its player waits, and if it's the right sort of thing ("is this a
// film?") it becomes an answer, for everyone, from then on.
//
//   1. search Wikidata for something with exactly that name (or other name)
//   2. ask whether it's what the question wants (content/wikidata.json: the
//      same rules that pull whole lists, only less strict about how well known)
//   3. yes: another name for a listed answer, or a new one with a count of 1.
//      Stored like one you accepted on the stats page (source 'learned'), so
//      loading prompts.json keeps it and `unlearn` removes it for good
//   4. the verdict is kept in `judgements`, so each guess is only asked about once
//
// Only the words of the guess are sent, never anything about who typed it. When
// Wikidata is slow, down or tells us to wait, the guess is simply "not on the
// list", as before; a slow answer still counts for the next player who tries.
// ANSWER_LOOKUP=0 turns it off.
import { readFileSync } from 'node:fs'
import { pool, withTx } from '../db.js'
import { readLearnBlocked, usable } from './learn.js'
import { SUGGEST_VIA, normalize, singular } from './text.js'

const SPECS = JSON.parse(readFileSync(new URL('../../content/wikidata.json', import.meta.url), 'utf8')).questions
export const LOOKUP = {
  waitMs: 2500, // how long a player waits for the verdict
  giveUpMs: 8000, // how long the server does
  atOnce: 3, // more than this many at a time aren't asked
  perDay: 3000,
  restMs: 10 * 60_000, // after Wikidata says "too many"
}
const HEADERS = { 'User-Agent': 'word-game-answer-check/1.0', Accept: 'application/json' }

const running = new Map() // "prompt|guess" -> its lookup, so two players asking at once share it
let restUntil = 0
let today = { day: '', asked: 0 }

export const canLookUp = (promptId) => promptId in SPECS

async function get(url, params) {
  const res = await fetch(`${url}?${new URLSearchParams(params)}`, { headers: HEADERS, signal: AbortSignal.timeout(LOOKUP.giveUpMs) })
  if (res.status === 429 || res.status === 503) {
    restUntil = Date.now() + LOOKUP.restMs
    throw new Error(`Wikidata asked us to wait (${res.status})`)
  }
  if (!res.ok) throw new Error(`Wikidata: ${res.status}`)
  const data = await res.json()
  if (data.error) {
    if (data.error.code === 'ratelimited' || data.error.code === 'maxlag') restUntil = Date.now() + LOOKUP.restMs
    throw new Error(`Wikidata: ${data.error.code}`)
  }
  return data
}

const ids = (list) => list.map((q) => `wd:${q}`).join(' ')
const path = (by) => (by.includes('/') ? `wdt:${by}` : by.split('|').map((p) => `wdt:${p}`).join('|'))

/** The query that keeps the ids that answer a question, starting from the ids. Pure, so it's tested. */
export function checkQuery(spec, found) {
  const under = spec.by === 'P171' ? 'wdt:P171*' : spec.by === 'P279' ? 'wdt:P279+' : `(${path(spec.by)})/wdt:P279*`
  const kind = spec.exact ? path(spec.by) : under
  const parts = [`VALUES ?i { ${ids(found)} }`, '?i wikibase:sitelinks ?n .', `?i ${kind} ?x . VALUES ?x { ${ids(spec.of)} }`]
  Object.entries(spec.with ?? {}).forEach(([p, v], k) => parts.push(`?i ${path(p)} ?w${k} . VALUES ?w${k} { ${ids(v)} }`))
  for (const p of spec.need ?? []) parts.push(`FILTER EXISTS { ?i wdt:${p} [] }`)
  for (const [p, v] of Object.entries(spec.without ?? {})) for (const q of v) parts.push(`FILTER NOT EXISTS { ?i wdt:${p} wd:${q} }`)
  for (const [p, year] of Object.entries(spec.before ?? {})) parts.push(`?i wdt:${p} ?date . FILTER(YEAR(?date) < ${Number(year)})`)
  return `SELECT DISTINCT ?i ?n WHERE { ${parts.join(' ')} } ORDER BY DESC(?n)`
}

/** Some fame is still needed: a home movie called "asdf" is on Wikidata too. */
export const fameNeeded = (spec) => Math.max(3, Math.round(spec.min / 4))

/** { name } of the best known thing with that name that answers the question, or { why }. */
async function ask(spec, key, input) {
  const s = await get('https://www.wikidata.org/w/api.php', {
    action: 'wbsearchentities', search: input, language: 'en', uselang: 'en', type: 'item', limit: 12, format: 'json',
  })
  const same = (t) => t && singular(normalize(t)) === key
  const found = (s.search ?? []).filter((x) => same(x.label) || same(x.match?.text))
  if (!found.length) return { why: 'unknown' }
  if (spec.skip?.some((x) => same(x))) return { why: 'left out' }
  const r = await get('https://query.wikidata.org/sparql', { format: 'json', query: checkQuery(spec, found.map((x) => x.id)) })
  const best = r.results.bindings.find((b) => Number(b.n.value) >= fameNeeded(spec))
  if (!best) return { why: 'something else' }
  const id = best.i.value.split('/').at(-1)
  return { name: found.find((x) => x.id === id).label ?? input }
}

const save = (db, promptId, key, verdict, answerId, note) =>
  db.query(
    `INSERT INTO judgements (prompt_id, normalized, verdict, answer_id, note) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (prompt_id, normalized) DO UPDATE SET verdict = $3, answer_id = $4, note = $5, created_at = now()`,
    [promptId, key, verdict, answerId, note],
  )

/** Puts an approved guess on the question's list; returns its answer's id. */
export async function accept(promptId, key, name, match) {
  const label = name.replace(/\s*\([^)]*\)$/, '').slice(0, 60)
  const listed = match(label)
  const same = listed.result === 'match' && !SUGGEST_VIA.has(listed.via) ? listed.answerId : null
  return withTx(async (c) => {
    let id = same
    if (!id) {
      const { rows } = await c.query(
        `INSERT INTO answers (prompt_id, name, count, source, learned_at) VALUES ($1, $2, 1, 'learned', now())
         ON CONFLICT (prompt_id, name) DO UPDATE SET name = EXCLUDED.name RETURNING id`,
        [promptId, label[0].toUpperCase() + label.slice(1)],
      )
      id = rows[0].id
    }
    for (const spelling of new Set([normalize(label), key])) {
      if (!spelling) continue
      await c.query(
        `INSERT INTO answer_spellings (prompt_id, spelling, answer_id, kind) VALUES ($1, $2, $3, 'learned') ON CONFLICT DO NOTHING`,
        [promptId, spelling, id],
      )
    }
    await save(c, promptId, key, same ? 'match' : 'new', id, 'wikidata')
    return id
  })
}

async function decide(promptId, input, key, match) {
  const verdict = await ask(SPECS[promptId], key, input)
  if (verdict.name) return accept(promptId, key, verdict.name, match)
  await save(pool, promptId, key, 'invalid', null, `wikidata: ${verdict.why}`)
  return null
}

/** The answer id of a guess Wikidata vouches for, or null (no, or no telling). */
export async function lookUp(promptId, input, match, { waitMs = LOOKUP.waitMs } = {}) {
  if (process.env.ANSWER_LOOKUP === '0' || !canLookUp(promptId)) return null
  const key = singular(normalize(input))
  const id = `${promptId}|${key}`
  let job = running.get(id)
  if (!job) {
    if (key.length < 3 || Date.now() < restUntil || running.size >= LOOKUP.atOnce) return null
    // (claimed before anything is awaited, so two players can't both start it)
    job = start(promptId, input, key, match)
      .catch((err) => {
        console.error('[lookup]', err.message)
        return null
      })
      .finally(() => running.delete(id))
    running.set(id, job)
  }
  let timer
  const late = new Promise((done) => (timer = setTimeout(done, waitMs, null)))
  return Promise.race([job, late]).finally(() => clearTimeout(timer))
}

async function start(promptId, input, key, match) {
  if (!usable(key, await readLearnBlocked())) return null
  const { rows } = await pool.query(
    `SELECT 1 FROM judgements WHERE prompt_id = $1 AND normalized = $2
     UNION ALL SELECT 1 FROM unlearned WHERE prompt_id = $1 AND spelling = ANY($3) LIMIT 1`,
    [promptId, key, [key, normalize(input)]],
  )
  if (rows.length) return null // asked before, or you said no
  const day = new Date().toISOString().slice(0, 10)
  if (today.day !== day) today = { day, asked: 0 }
  if (today.asked++ >= LOOKUP.perDay) return null
  return decide(promptId, input.trim(), key, match)
}
