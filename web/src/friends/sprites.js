// Flock mode's sheep and wolf: the same pixel sprites as the daily and
// Unlimited (assets/sprites/sheep and assets/sprites/wolf, facing right).
// Each sheep's wool is tinted to its player's colour. Every animation becomes
// one strip of frames (a sprite sheet), cropped to the drawn pixels, which CSS
// plays (see .sprite in SkyView.css).
//
//   sheep: idle, walking, sniff, eating        wolf: running, and fat (thin to fat, one frame each)
import { useSyncExternalStore } from 'react'
import { boundsOf, framesIn } from '../scene/spriteFolders'
import { SHEEP_COLORS } from './puffs'
import { tinted } from './art'

const files = import.meta.glob('../assets/sprites/{sheep,wolf}/*/*.png', { eager: true, query: '?url', import: 'default' })

export const SHEEP_ACTIONS = ['idle', 'walking', 'sniff', 'eating']

// one strip of frames, each cropped to `box`
function strip(frames, box) {
  const c = document.createElement('canvas')
  c.width = box.w * frames.length
  c.height = box.h
  const g = c.getContext('2d')
  g.imageSmoothingEnabled = false
  frames.forEach((f, i) => g.drawImage(f, box.x, box.y, box.w, box.h, i * box.w, 0, box.w, box.h))
  return c
}

const sheetOf = (c, n, box) => ({ url: c.toDataURL(), n, w: box.w, h: box.h })

// { sheep: { colour: { idle, walking, eating } }, wolf: { running, fat: [thin..fat] } } where each is { url, n, w, h }
let sprites = null
const listeners = new Set()

async function load() {
  try {
    const sheep = Object.fromEntries(await Promise.all(SHEEP_ACTIONS.map(async (a) => [a, await framesIn(files, `sheep/${a}`)])))
    const box = boundsOf(Object.values(sheep).flat())
    const out = {}
    const strips = Object.fromEntries(SHEEP_ACTIONS.map((a) => [a, strip(sheep[a], box)]))
    for (const [colour, dye] of Object.entries(SHEEP_COLORS)) {
      // (each is dyed the first time it's shown: there are dozens)
      out[colour] = {}
      for (const a of SHEEP_ACTIONS) {
        let made = null
        Object.defineProperty(out[colour], a, { get: () => (made ??= sheetOf(tinted(strips[a], dye, box.w), sheep[a].length, box)) })
      }
    }
    const running = await framesIn(files, 'wolf/running')
    const wolfBox = boundsOf(running)
    const fatness = await framesIn(files, 'wolf/fatness')
    const fatBox = boundsOf(fatness)
    sprites = {
      sheep: out,
      wolf: {
        running: sheetOf(strip(running, wolfBox), running.length, wolfBox),
        fat: fatness.map((f) => sheetOf(strip([f], fatBox), 1, fatBox)),
      },
    }
    listeners.forEach((l) => l())
  } catch (err) {
    console.error('[flock] could not load the sprites:', err)
  }
}
load()

const subscribe = (l) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

/** The sprite sheets, once they've loaded (null until then). */
export const useSprites = () => useSyncExternalStore(subscribe, () => sprites)

/** CSS for one sprite sheet playing (or standing on its first frame). */
export const sheetStyle = (sheet, ms = 600) => ({
  backgroundImage: `url(${sheet.url})`,
  '--w': sheet.w,
  '--h': sheet.h,
  '--n': sheet.n,
  '--dur': `${ms}ms`,
})
