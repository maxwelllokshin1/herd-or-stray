// How an answer went, shown over the player's sheep (SkyView) and on the scores
// card: the same titles as the daily's, by the same points, plus the one thing
// only a room can do: two friends clashing on a Stray side.
import { MAX_POINTS, badgeFor, titleFor } from '../daily/titles'

/** { good, lone, text, sticker } for a group of a side's result (or null: no answer). */
export function verdictFor(label, group) {
  if (!group) return null
  const q = { label, points: group.points }
  return {
    good: group.points >= 60,
    lone: label === 'stray' && group.points >= 90, // off on its own, like a wolf should be
    text: group.clash ? 'Clash!' : titleFor(q),
    sticker: group.clash ? 'sheep' : badgeFor(q).sticker,
  }
}

/** One line for the reveal card about your own answer (its group, or undefined). */
export function adviceFor(label, group) {
  if (!group) return 'Time ran out'
  if (group.free) return 'The free answer: 0 points'
  if (group.clash) return 'A friend said it too: only 30'
  if (label === 'herd' && group.seats.length > 1) return group.points >= MAX_POINTS ? 'As good as it gets!' : 'A friend said it too: +30'
  if (label === 'herd') return { 120: 'The #1 answer!', 90: 'A top 3 answer', 60: 'A top 10 answer' }[group.points] ?? 'Not many people say that'
  return { 120: 'Hardly anyone says that!', 90: 'Not many people say that', 60: 'A top 6 answer' }[group.points] ?? 'A top 3 answer'
}
