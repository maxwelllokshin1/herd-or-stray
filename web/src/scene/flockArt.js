// The flock's animations, read from the sprite folders:
//
//   assets/sprites/sheep/<animation>/*.png
//   assets/sprites/ram/<animation>/*.png
//
// Each animation folder (idle, walking, sniff, eating) holds its frames, played
// in file-name order. Frames are 32x32 pixel art saved at 4x, facing right.
// Drop in more frames or a new breed folder and they're picked up.
//
// A sheep moves between animations in a set order (see nextMood):
//   idle -> walking or sniff,  walking -> idle,  sniff -> eating,  eating -> idle
import { flipped } from './pixels'
import { framesIn } from './spriteFolders'

export const BREEDS = ['sheep', 'ram']
export const MOODS = ['idle', 'walking', 'sniff', 'eating']

// steps per frame, so each animation plays at its own pace
const FRAME_STEPS = { idle: 30, walking: 9, sniff: 14, eating: 12 }
// how long a sheep stays in each animation, in steps (60 a second)
const MOOD_STEPS = { idle: [60, 260], walking: [120, 360], sniff: [50, 130], eating: [180, 480] }
export const FEET = 28 // rows from the top of a frame to below the hooves

const files = import.meta.glob('../assets/sprites/{sheep,ram}/*/*.png', { eager: true, query: '?url', import: 'default' })

let cached = null
/** { sheep: { 1: { idle: [frames], ... }, -1: {...} }, ram: {...} } (read once) */
export function loadFlockArt() {
  cached ??= readFlockArt().catch((err) => {
    cached = null // try again next time
    throw err
  })
  return cached
}

async function readFlockArt() {
  const art = {}
  for (const breed of BREEDS) {
    const right = {}
    for (const mood of MOODS) right[mood] = await framesIn(files, `${breed}/${mood}`)
    if (MOODS.some((m) => !right[m].length)) continue // a breed missing an animation is left out
    const left = Object.fromEntries(MOODS.map((m) => [m, right[m].map(flipped)]))
    art[breed] = { 1: right, [-1]: left }
  }
  return art
}

export const randomBreed = (rand, art) => {
  const have = BREEDS.filter((b) => art[b])
  return have[Math.floor(rand() * have.length)]
}

/** The animation that follows `mood`, and how long it lasts. */
export function nextMood(mood, rand) {
  const next = mood === 'idle' ? (rand() < 0.5 ? 'walking' : 'sniff') : mood === 'sniff' ? 'eating' : 'idle'
  const [lo, hi] = MOOD_STEPS[next]
  return { mood: next, steps: Math.floor(lo + rand() * (hi - lo)) }
}

/** The frame to draw for a sheep in `mood`, `time` steps in (phase staggers the flock). */
export function frameOf(art, breed, dir, mood, time, phase = 0) {
  const frames = art[breed][dir][mood]
  return frames[Math.floor((time + phase) / FRAME_STEPS[mood]) % frames.length]
}
