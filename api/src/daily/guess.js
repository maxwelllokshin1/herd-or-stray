// What a guess means for a prompt, read from its answer list: exact names,
// other names, plurals, known typos, kinds of a listed answer, near-misses and
// parts of a longer one (see text.js). One the list doesn't have is looked up on
// Wikidata, on the questions that can be (see lookup.js). What's still not
// known is saved as a miss, for the stats page.
import { pool } from '../db.js'
import { rulesFor } from './kinds.js'
import { lookUp } from './lookup.js'
import { makeMatcher } from './text.js'

/** The matcher of one question, as its list is now. */
export async function matcherFor(db, promptId) {
  const spellings = await db.query(
    `SELECT s.spelling, s.answer_id AS "answerId", s.kind, a.count FROM answer_spellings s JOIN answers a ON a.id = s.answer_id
     WHERE s.prompt_id = $1`,
    [promptId],
  )
  const broad = await db.query('SELECT term FROM broad_terms WHERE prompt_id = $1', [promptId])
  return makeMatcher(
    spellings.rows,
    broad.rows.map((r) => r.term),
    rulesFor(promptId),
  )
}

/**
 * { result: 'match', answerId, via, text } | { result: 'too_broad' | 'not_listed' | 'empty', text }
 */
export async function resolveGuess(promptId, input) {
  const match = await matcherFor(pool, promptId)
  const m = match(input)
  if (m.result !== 'not_listed') return m
  const found = await lookUp(promptId, input, match)
  return found ? { result: 'match', answerId: found, via: 'lookup', text: m.text } : m
}
