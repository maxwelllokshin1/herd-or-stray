// ---- the daily, Unlimited and friends mode: 0, 30, 60, 90 or 120 ---------------------------
//
// By where the answer ranks among everyone's answers to that prompt:
//
//            120             90             60            30
//   Herd     the #1 answer   #2 or #3       #4 to #10     anything else
//   Stray    the rarest      #7 to #25      #4 to #6      the top 3
//
// The example shown with the question is worth 0 on both sides, and the ranking
// is of all the other answers. Running out of time is 0. Most prompts have a handful of answers people often
// give and then a long tail tied for the fewest: that tail is "the rarest" on
// the Stray side (so is anything past #25), and "anything else" on the Herd side.
export const MAX_POINTS = 120

// Every listed answer starts with a vote of 1, so a question with a thousand rare
// answers would make its favourites look unpopular. Only this many of those count.
const MAX_LONE = 50

/** How many votes a prompt's answers got between them: what a share is a share of. */
export function crowdOf(counts) {
  let voted = 0
  let lone = 0
  for (const n of counts) {
    if (n > 1) voted += n
    else lone += n
  }
  return voted + Math.min(lone, MAX_LONE)
}

/** `counts`: the counts of every answer to the prompt. */
export function judge(label, count, counts) {
  const total = crowdOf(counts)
  const rank = 1 + counts.filter((n) => n > count).length
  const tail = rank > 3 && count <= Math.min(...counts)
  let points
  if (label === 'herd') points = rank === 1 ? 120 : rank <= 3 ? 90 : rank <= 10 && !tail ? 60 : 30
  else points = rank <= 3 ? 30 : tail || rank > 25 ? 120 : rank <= 6 ? 60 : 90
  return { share: total ? count / total : 0, points }
}

/**
 * judge() for one answer of a prompt. `rows`: [{ id, count }], all its answers.
 * `example`: the id of the one given away with the question.
 */
export function judgeAnswer(label, id, rows, example = null) {
  const is = (r, x) => x != null && String(r.id) === String(x)
  const count = rows.find((r) => is(r, id)).count
  const share = count / crowdOf(rows.map((r) => r.count))
  if (is({ id }, example)) return { share, points: 0 }
  return { share, points: judge(label, count, rows.filter((r) => !is(r, example)).map((r) => r.count)).points }
}

// Which animation plays for a result.
//  Herd:  90+ big flock with rams, 60 a few sheep, 30 alone
//  Stray: 90+ lone wolf, 60 the meadow's edge, 30 the woolly pile
export function outcome(label, points, timedOut = false) {
  if (timedOut) return 'timeout'
  if (label === 'herd') return points >= 90 ? 'flock' : points <= 30 ? 'alone' : 'few'
  return points >= 90 ? 'wolf' : points <= 30 ? 'pile' : 'edge'
}
