// Share = that answer's frozen count / all counts for the prompt.
//
// Share            Herd  Stray
// 30% or more       100     10
// 10% to < 30%       60     30
// 3% to < 10%        30     60
// under 3%           10    100

const HERD = [100, 60, 30, 10]
const STRAY = [10, 30, 60, 100]

// Which row of the table. Integer maths, so 30 of 100 is exactly 30%.
function band(count, total) {
  if (count * 100 >= total * 30) return 0
  if (count * 100 >= total * 10) return 1
  if (count * 100 >= total * 3) return 2
  return 3
}

export function score(label, count, total) {
  if (!total || !count) return { share: 0, points: label === 'herd' ? 10 : 100 }
  const row = band(count, total)
  return { share: count / total, points: (label === 'herd' ? HERD : STRAY)[row] }
}

// Which animation plays for a result.
//  Herd:  100 big flock with rams, 60/30 a few sheep, 10 alone
//  Stray: 100 lone wolf, 60/30 the meadow's edge, 10 the woolly pile
export function outcome(label, points, timedOut = false) {
  if (timedOut) return 'timeout'
  if (label === 'herd') return points === 100 ? 'flock' : points === 10 ? 'alone' : 'few'
  return points === 100 ? 'wolf' : points === 10 ? 'pile' : 'edge'
}

export const MAX_TOTAL = 500
