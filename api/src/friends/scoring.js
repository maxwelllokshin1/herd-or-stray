// Scoring for friends mode: the daily's points (0, 30, 60, 90 or 120 by how
// common the answer is worldwide: judge() in daily/scoring.js), with one twist
// a side for playing in a room:
//
//   Herd   a friend said it too: one step up (+30, 120 at most)
//   Stray  a friend said it too: a clash, and it's only worth 30
//
// Giving back the example shown with the question is worth 0 on either side, no
// matter who else said it. The last card is golden: its points count double.
import { MAX_POINTS, judgeAnswer } from '../daily/scoring.js'

export const STEP = 30
export const GOLDEN = 2 // the last card's points, times this

/**
 * One side's groups and points.
 *   answers  { seat: { answerId, name } }  (seats that answered; others score 0)
 *   world    { answerId: count }  worldwide counts for the prompt's answers
 *   example  the id of the answer given away with the question (worth 0)
 *   times    what the points are multiplied by (GOLDEN on the last card)
 * Returns { groups: [{ key, answerId, name, seats, wolf, share, points, clash }],
 *           points: { seat: { base, total, matches } } }
 * A group's points (and `base`) are 0 to 120; `total` is what was added to the
 * score. Groups are biggest first; a wolf is an answer only one player gave
 * (when at least two answered).
 */
export function scoreRound({ label, answers, world, example = null, times = 1 }) {
  const rows = Object.entries(world).map(([id, count]) => ({ id, count: Number(count) }))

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
    const together = g.seats.length > 1
    g.free = example != null && String(g.answerId) === String(example)
    g.wolf = !together && answered > 1 && !g.free
    // (no worldwide counts to go by: the room alone decides)
    const known = rows.some((r) => r.count > 0)
    const all = world[g.answerId] == null ? [...rows, { id: g.answerId, count: 0 }] : rows
    const world_ = known ? judgeAnswer(label, g.answerId, all, example) : { share: 0, points: label === 'herd' ? 60 : MAX_POINTS }
    g.share = world_.share
    g.clash = label === 'stray' && together && !g.free
    if (g.free) g.points = 0
    else if (label === 'herd') g.points = Math.min(MAX_POINTS, world_.points + (together ? STEP : 0))
    else g.points = together ? STEP : world_.points
    for (const seat of g.seats) points[seat] = { base: g.points, total: g.points * times, matches: g.free ? 0 : g.seats.length - 1 }
  }
  return { groups, points }
}

/**
 * The awards at the end, from every round's result:
 *   Chief Shepherd          most friends matched, over the whole game
 *   Lone Wolf of the Night  most answers nobody else in the room gave
 *   Wool Twins              the two who gave the same answer most often
 *   Flip of the Night       most points from the two sides of one card
 *   Top Dog                 most friends their dog saved from the wolf (`rescues`: { seat: how many })
 * Ties go to the higher score. An award nobody earned is left out.
 */
export function awardsFor(results, scores, rescues = {}) {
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
      if (g.free) continue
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
  // (each result knows its card; the golden card's doubling doesn't count here)
  const flips = {}
  for (const r of results) {
    if (r.card == null) continue
    for (const [seat, p] of Object.entries(r.points)) {
      const key = `${r.card}+${seat}`
      flips[key] = (flips[key] ?? 0) + p.base
    }
  }
  const topFlip = Math.max(0, ...Object.values(flips))
  if (topFlip) {
    const seat = Object.keys(flips).filter((k) => flips[k] === topFlip).map((k) => k.split('+')[1]).sort(better)[0]
    awards.push({ id: 'flip', name: 'Flip of the Night', about: `${topFlip} of ${2 * MAX_POINTS} on one card`, seats: [seat], count: topFlip })
  }
  const dog = best(rescues)
  if (dog) awards.push({ id: 'dog', name: 'Top Dog', about: `Saved ${dog.count === 1 ? 'a friend' : `${dog.count} friends`} from the wolf`, ...dog })
  return awards
}
