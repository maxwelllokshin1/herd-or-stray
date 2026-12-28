// How answers change the scene behind the daily.
//
//  Herd:  sheep join your flock, more for a more popular answer
//         (1% -> 1 sheep, 10% -> 3, 40% -> 6, 60%+ -> 8)
//  Stray: your costume unzips, more for a rarer answer. Each Stray question
//         can open its share of the zipper: all rare answers = fully a wolf.
//  End:   the wolf eats (flock x wolf showing) sheep.

import { themeOf } from './themes'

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
    if (q.state !== 'locked' || !q.points) continue // (out of time, or the free answer: nothing happens)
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
  const phase = feast ? 6 : (5 * answered) / (daily.questions.length || 1)
  // the day's theme picks the landscape
  const biome = themeOf(daily.theme)?.biome ?? 0
  return { target: { active: true, biome, herd, wolf, lastRarity, feast, eaten, phase }, effects }
}

// ---- Unlimited: one long walk across every night of a game ----------------
//
// The flock and the costume carry on from night to night (the meadow keeps
// walking: see scene/endlessWalk.js). The light stays soft and still, with no
// sun going down to hurry you; the landscape changes every 12 questions
// (scene/biomes.js); at the very end of the game night falls and the wolf
// eats every sheep.

const WALK_LIGHT = 1.5 // a soft morning, all game long (see scene/daylight.js)
const MOST_WOLF = 0.9 // the costume never quite comes off until the end
const UNZIP_EACH = 0.1 // a very rare Stray answer opens it this much

/** What one night added to the walk: { answered, sheep, rarities }. */
export function nightStats(daily) {
  const out = { answered: 0, sheep: 0, rarities: [] }
  for (const q of daily.questions) {
    if (q.state !== 'locked') continue
    out.answered++
    if (!q.points) continue
    if (q.label === 'herd') out.sheep += sheepFor(q.share)
    else out.rarities.push(rarity(q.share))
  }
  return out
}

/** The walk's scene target after the nights before (game.past) and this one. */
export function walkFor(game, daily, { end = false, every = 10 } = {}) {
  const nights = [...(game?.past ?? []), nightStats(daily)]
  const herd = BASE_FLOCK + nights.reduce((s, n) => s + (n.sheep ?? 0), 0)
  const rarities = nights.flatMap((n) => n.rarities ?? [])
  const answered = nights.reduce((s, n) => s + (n.answered ?? 0), 0)
  // each Stray answer opens the costume a little (more for a rarer answer)
  const wolf = Math.min(MOST_WOLF, rarities.reduce((s, r) => s + r * UNZIP_EACH, 0))
  return {
    active: true,
    mode: 'endless',
    herd,
    wolf,
    lastRarity: rarities.at(-1) ?? 0,
    end,
    feast: end,
    eaten: end ? herd : 0,
    phase: end ? 6 : WALK_LIGHT,
    biome: Math.floor(answered / every),
    answered,
  }
}
