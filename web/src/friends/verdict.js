// Was an answer what the round asked for? Shown after the reveal, over the
// player's sheep (SkyView) and on the reveal card, so players learn the rule:
//
//   Herd   give the common answer: matching a friend, or one a good share of
//          the world gives, is good. A rare answer strays from the herd: bad.
//   Stray  give a rare answer: under 1% of the world, and nobody in the room
//          said it too. Anything more common is bad.
export const RARE = 0.01 // under this share of the world, an answer is "in the 1%"
export const COMMON = 0.05 // a Herd answer at least this common is with the herd

/** { good, text } for a group of a round's result (or null: no answer). */
export function verdictFor(label, group) {
  if (!group) return null
  const share = group.share ?? 0
  const together = group.seats.length > 1
  if (label === 'herd') {
    return together || share >= COMMON ? { good: true, text: 'With the herd!' } : { good: false, text: 'Strayed' }
  }
  if (!together && share < RARE) return { good: true, text: 'Lone wolf!' }
  return { good: false, text: together ? 'Matched' : 'Too common' }
}

/** One line for the reveal card about your own answer. */
export function adviceFor(label, verdict) {
  if (!verdict) return null
  if (label === 'herd') {
    return verdict.good
      ? 'You went with the crowd!'
      : 'Too rare. Herd wants the common answer.'
  }
  return verdict.good
    ? 'A 1% answer!'
    : 'Too popular. Stray wants under 1%.'
}
