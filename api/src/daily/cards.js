// A daily (and an Unlimited round) is 3 cards. Each card is one prompt asked
// twice: the Herd side first, then flipped to the Stray side. In the database
// they're 6 questions (positions 1 to 6), two in a row with the same prompt.
// (Dailies from before the cards had 5 prompts, each asked one way: those come
// out as 5 cards with a single side.)
import { MAX_POINTS } from './scoring.js'

/** position -> { card, cards, sides } for questions in the order they're played. */
export function cardsOf(questions) {
  const ids = [...new Set(questions.map((q) => q.prompt_id))]
  return new Map(
    questions.map((q) => [
      q.position,
      { card: ids.indexOf(q.prompt_id) + 1, cards: ids.length, sides: questions.filter((x) => x.prompt_id === q.prompt_id).length },
    ]),
  )
}

export const maxTotalOf = (questions) => MAX_POINTS * questions.length

// a steady shuffle: the same picks every time for the same seed
const hash = (s) => [...s].reduce((h, ch) => Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0, 2166136261)

/**
 * What a finished card shows: the 3 most common answers and 3 rare ones.
 * `answers` is [{ name, count, source }] (rare ones only come from the bank, so
 * nothing players typed is put on show).
 */
export function peek(answers, seed) {
  const sorted = [...answers].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
  const fewest = sorted.at(-1)?.count
  const rare = sorted
    .filter((a, i) => i >= 3 && (i >= 25 || a.count === fewest) && a.source === 'bank')
    .sort((a, b) => hash(seed + a.name) - hash(seed + b.name))
  return { top: sorted.slice(0, 3).map((a) => a.name), rare: rare.slice(0, 3).map((a) => a.name) }
}
