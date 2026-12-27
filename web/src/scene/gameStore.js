// How the daily tells the background what to show. The daily screen sets a
// target; the pasture animates from what it's showing now to that target.
//
// target = {
//   active      playing the daily (false: the normal wandering meadow)
//   herd        sheep in your flock (not counting you)
//   wolf        0..1, how far your sheep costume is unzipped
//   lastRarity  0..1, how rare the latest Stray answer was (how far you stray)
//   feast       the day is over: the wolf eats
//   eaten       how many sheep it eats
//   biome       which landscape (see biomes.js)
//   phase       time of day: 0 morning ... 5 sunset, 6 night (see daylight.js)
// }

let target = { active: false }
const listeners = new Set()

export function setPastureGame(next) {
  target = next
  listeners.forEach((fn) => fn(target))
}

export function watchPastureGame(fn) {
  listeners.add(fn)
  fn(target)
  return () => listeners.delete(fn)
}
