// Every answer scores 1 to 100, measured against the most popular answer to
// the same prompt (top):
//
//   Herd   the most popular answer scores 100; others score by how close
//          they came to it (half as many people -> 50)
//   Stray  the rarest answers score close to 100; the most popular scores 1
//
// An answer nobody has given yet counts as 0 people.
export function score(label, count, total, top) {
  const share = total ? count / total : 0
  const near = top ? Math.min(1, count / top) : 0
  const points = label === 'herd' ? Math.round(100 * near) : Math.round(100 * (1 - near))
  return { share, points: Math.max(1, Math.min(100, points)) }
}

// Which animation plays for a result.
//  Herd:  90+ big flock with rams, 30+ a few sheep, below that alone
//  Stray: 90+ lone wolf, 30+ the meadow's edge, below that the woolly pile
export function outcome(label, points, timedOut = false) {
  if (timedOut) return 'timeout'
  if (label === 'herd') return points >= 90 ? 'flock' : points < 30 ? 'alone' : 'few'
  return points >= 90 ? 'wolf' : points < 30 ? 'pile' : 'edge'
}

export const MAX_TOTAL = 500
