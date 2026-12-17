// How answers change the scene behind the daily.
//
//  Herd:  sheep join your flock, more for a more popular answer
//         (1% -> 1 sheep, 10% -> 3, 40% -> 6, 60%+ -> 8)
//  Stray: your costume unzips, more for a rarer answer. Each Stray question
//         can open its share of the zipper: all rare answers = fully a wolf.
//  End:   the wolf eats (flock x wolf showing) sheep.

export const BASE_FLOCK = 2 // sheep with you before the first question

export function sheepFor(share) {
  return Math.max(1, Math.min(8, Math.round(10 * Math.sqrt(share ?? 0))))
}

// 0..1: how close the answer came to being one nobody else gave
const RARITY = [
  [0.01, 1],
  [0.03, 0.8],
  [0.1, 0.55],
  [0.3, 0.25],
  [0.6, 0],
]
export function rarity(share) {
  const s = Math.max(1e-4, share ?? 1)
  if (s <= RARITY[0][0]) return 1
  for (let i = 1; i < RARITY.length; i++) {
    const [s1, r1] = RARITY[i]
    if (s <= s1) {
      const [s0, r0] = RARITY[i - 1]
      const t = (Math.log(s) - Math.log(s0)) / (Math.log(s1) - Math.log(s0))
      return r0 + (r1 - r0) * t
    }
  }
  return 0
}

/** The scene target after the locked questions (in the order they were played). */
export function sceneFor(daily, { feast = false } = {}) {
  const strays = daily.questions.filter((q) => q.label === 'stray').length || 1
  let herd = BASE_FLOCK
  let wolf = 0
  let lastRarity = 0
  const effects = {}
  for (const q of daily.questions) {
    if (q.state !== 'locked' || q.timedOut) continue
    if (q.label === 'herd') {
      const n = sheepFor(q.share)
      herd += n
      effects[q.position] = { sheep: n }
    } else {
      lastRarity = rarity(q.share)
      const before = wolf
      wolf = Math.min(1, wolf + lastRarity / strays)
      effects[q.position] = { unzip: wolf - before, wolf }
    }
  }
  const eaten = Math.round(herd * wolf)
  // the sun moves on with every answered question; night falls for the feast
  const answered = daily.questions.filter((q) => q.state === 'locked').length
  const phase = feast ? 6 : answered
  return { target: { active: true, herd, wolf, lastRarity, feast, eaten, phase }, effects }
}
