// Scoring for friends mode. With a handful of players a share of the room
// jumps in big steps (20% with 5 players), so the daily's cutoffs don't work.
// The room comes first, then a bonus from the worldwide counts:
//
//   Herd   up to 70 for the friends who matched you (each one is worth
//          70 / the number of other players who answered), plus up to 30 if
//          your answer is also common worldwide
//   Stray  70 if no friend matched you, split between you if someone did
//          (70 / the number of you), plus up to 30 if it's rare worldwide
//
// The bonus rewards knowing the world and not just your friends, and stops a
// room winning by all typing the same obscure thing. Most a round: 100.
import { score } from '../daily/scoring.js'

export const ROOM_POINTS = 70
export const WORLD_POINTS = 30

/**
 * One round's groups and points.
 *   answers  { seat: { answerId, name } }  (seats that answered; others score 0)
 *   world    { answerId: count }  worldwide counts for the prompt's answers
 * Returns { groups: [{ key, answerId, name, seats, wolf, share }], points: { seat: { room, bonus, total, matches } } }
 * Groups are biggest first; a wolf is an answer only one player gave (when at
 * least two answered).
 */
export function scoreRound({ label, answers, world }) {
  const counts = Object.values(world).map(Number)
  const total = counts.reduce((s, n) => s + n, 0)
  const top = Math.max(0, ...counts)

  const byAnswer = new Map()
  for (const [seat, a] of Object.entries(answers)) {
    if (!a) continue
    if (!byAnswer.has(a.answerId)) byAnswer.set(a.answerId, { key: String(a.answerId), answerId: a.answerId, name: a.name, seats: [] })
    byAnswer.get(a.answerId).seats.push(seat)
  }
  const answered = [...byAnswer.values()].reduce((s, g) => s + g.seats.length, 0)
  const groups = [...byAnswer.values()].sort((a, b) => b.seats.length - a.seats.length || a.name.localeCompare(b.name))

  const points = {}
  for (const g of groups) {
    g.wolf = g.seats.length === 1 && answered > 1
    const count = Number(world[g.answerId] ?? 0)
    g.share = total ? count / total : 0
    const matches = g.seats.length - 1
    let room
    if (label === 'herd') room = answered > 1 ? Math.round((ROOM_POINTS * matches) / (answered - 1)) : 0
    else room = Math.round(ROOM_POINTS / (matches + 1))
    const bonus = Math.round((WORLD_POINTS * score(label, count, total, top).points) / 100)
    for (const seat of g.seats) points[seat] = { room, bonus, total: room + bonus, matches }
  }
  return { groups, points }
}

/**
 * The awards at the end, from every round's result:
 *   Chief Shepherd          most friends matched, over the whole game
 *   Lone Wolf of the Night  most answers nobody else in the room gave
 *   Wool Twins              the two who gave the same answer most often
 * Ties go to the higher score. An award nobody earned is left out.
 */
export function awardsFor(results, scores) {
  const better = (a, b) => (scores[b] ?? 0) - (scores[a] ?? 0)
  const best = (tally) => {
    const top = Math.max(0, ...Object.values(tally))
    if (!top) return null
    return { seats: [Object.keys(tally).filter((s) => tally[s] === top).sort(better)[0]], count: top }
  }

  const matches = {}
  const wolves = {}
  const pairs = {}
  for (const r of results) {
    for (const [seat, p] of Object.entries(r.points)) matches[seat] = (matches[seat] ?? 0) + p.matches
    for (const g of r.groups) {
      if (g.wolf) wolves[g.seats[0]] = (wolves[g.seats[0]] ?? 0) + 1
      for (let i = 0; i < g.seats.length; i++) {
        for (let j = i + 1; j < g.seats.length; j++) {
          const key = [g.seats[i], g.seats[j]].sort().join('+')
          pairs[key] = (pairs[key] ?? 0) + 1
        }
      }
    }
  }

  const awards = []
  const shepherd = best(matches)
  if (shepherd) awards.push({ id: 'shepherd', name: 'Chief Shepherd', about: `Matched friends ${shepherd.count} time${shepherd.count === 1 ? '' : 's'}`, ...shepherd })
  const wolf = best(wolves)
  if (wolf) awards.push({ id: 'wolf', name: 'Lone Wolf of the Night', about: `${wolf.count} answer${wolf.count === 1 ? '' : 's'} nobody else gave`, ...wolf })
  const topPair = Math.max(0, ...Object.values(pairs))
  if (topPair) {
    const both = (key) => key.split('+').reduce((s, seat) => s + (scores[seat] ?? 0), 0)
    const key = Object.keys(pairs).filter((k) => pairs[k] === topPair).sort((a, b) => both(b) - both(a))[0]
    awards.push({ id: 'twins', name: 'Wool Twins', about: `Said the same thing ${topPair} time${topPair === 1 ? '' : 's'}`, seats: key.split('+'), count: topPair })
  }
  return awards
}
