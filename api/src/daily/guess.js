// What a guess means for a prompt, read from its answer list: exact names,
// other names, plurals, known typos, kinds of a listed answer, and near-misses
// (see text.js). Guesses that aren't on the list are saved as misses
// (npm run daily -- report) so new answers can be added by hand.
import { pool } from '../db.js'
import { rulesFor } from './kinds.js'
import { makeMatcher } from './text.js'

/**
 * { result: 'match', answerId, via, text } | { result: 'too_broad' | 'not_listed' | 'empty', text }
 */
export async function resolveGuess(promptId, input) {
  const spellings = await pool.query('SELECT spelling, answer_id AS "answerId", kind FROM answer_spellings WHERE prompt_id = $1', [promptId])
  const broad = await pool.query('SELECT term FROM broad_terms WHERE prompt_id = $1', [promptId])
  return makeMatcher(
    spellings.rows,
    broad.rows.map((r) => r.term),
    rulesFor(promptId),
  )(input)
}
