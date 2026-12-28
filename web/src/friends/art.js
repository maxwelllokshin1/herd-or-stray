// Your own art for friends mode, read from assets/friends/. Anything you
// leave out is drawn by the game (partyField.js, puffs.js). See
// assets/friends/README.md.
//
//   assets/friends/meadow.png          the green (partyField.js), stretched to cover the screen
//   assets/friends/meadow-tile.png     ...or a tile, repeated across it
//   assets/friends/meadow-night.png    the meadow at night (Stray rounds); otherwise it's darkened
//   assets/friends/sheep/sheep.png     one sheep, tinted to each colour (draw it white)
//   assets/friends/sheep/<colour>.png  a sheep for one colour (white, cream, grey, charcoal,
//                                      pink, sky, mint, lilac, butter, peach, cocoa, berry,
//                                      and the rest of SHEEP_COLORS in puffs.js);
//                                      a .gif is played as it is
//
// Pixel art can be saved at any whole-number size (1x, 2x, 4x): it's shrunk
// back to one art pixel per pixel, then drawn at the game's own scale.
import { useSyncExternalStore } from 'react'
import { artFrom } from '../scene/scenery'
import { SHEEP_COLORS } from './puffs'
import { fleeceOf } from './fleece'

const files = import.meta.glob('../assets/friends/*.{png,gif}', { eager: true, query: '?url', import: 'default' })
const sheepFiles = import.meta.glob('../assets/friends/sheep/*.{png,gif}', { eager: true, query: '?url', import: 'default' })

const byName = (list) => Object.fromEntries(Object.entries(list).map(([path, url]) => [path.split('/').pop().toLowerCase(), url]))
const top = byName(files)
const sheep = byName(sheepFiles)
const fileFor = (list, name) => list[`${name}.png`] ?? list[`${name}.gif`]

// what has loaded: { meadow: { url, w, h, tile }, night: {...}, sheep: { colour: { url, w } } }
let art = { meadow: null, night: null, sheep: {} }
const listeners = new Set()
const changed = (patch) => {
  art = { ...art, ...patch }
  listeners.forEach((l) => l())
}

const asUrl = (c) => c.toDataURL()

const read = new WeakMap()
/** What's in a picture (read back once: it's slow, and each is dyed many times over). */
function pixelsOf(base) {
  if (!read.has(base)) {
    const c = document.createElement('canvas')
    c.width = base.width
    c.height = base.height
    const g = c.getContext('2d', { willReadFrequently: true })
    g.drawImage(base, 0, 0)
    read.set(base, g.getImageData(0, 0, c.width, c.height).data)
  }
  return read.get(base)
}

// wool is the light, greyish part of the picture: tint it, keep the outline and face
/** `dye`: a colour, or a sheep's { wool, fleece } (puffs.js). `frameW`: how wide each picture in a strip of them is; `flip`: it faces left. */
export function tinted(base, dye, frameW = base.width, flip = false) {
  const hex = dye.wool ?? dye
  const c = document.createElement('canvas')
  c.width = base.width
  c.height = base.height
  const g = c.getContext('2d')
  const img = new ImageData(new Uint8ClampedArray(pixelsOf(base)), c.width, c.height)
  const px = img.data
  const n = parseInt(hex.slice(1), 16)
  const tint = [n >> 16, (n >> 8) & 255, n & 255]
  const isWool = (i) => {
    if (!px[i + 3]) return false
    const max = Math.max(px[i], px[i + 1], px[i + 2])
    return max >= 140 && max - Math.min(px[i], px[i + 1], px[i + 2]) <= 40 // (dark or colourful: not wool)
  }
  if (!dye.fleece) {
    for (let i = 0; i < px.length; i += 4) if (isWool(i)) for (let k = 0; k < 3; k++) px[i + k] = Math.round((px[i + k] * tint[k]) / 255)
  } else {
    const at = fleeceOf(dye.fleece)
    for (let x0 = 0; x0 < c.width; x0 += frameW) {
      // where this frame's wool is, then the pattern laid over it
      const spots = []
      let [left, right, top] = [frameW, 0, c.height]
      for (let y = 0; y < c.height; y++) {
        for (let x = 0; x < frameW; x++) {
          const i = (y * c.width + x0 + x) * 4
          if (!isWool(i)) continue
          spots.push([x, y, i])
          left = Math.min(left, x)
          right = Math.max(right, x)
          top = Math.min(top, y)
        }
      }
      for (const [x, y, i] of spots) {
        const color = at(flip ? right - x : x - left, y - top)
        for (let k = 0; k < 3; k++) px[i + k] = Math.min(255, Math.round((px[i + k] * color[k]) / 225))
      }
    }
  }
  g.putImageData(img, 0, 0)
  return c
}

async function picture(url) {
  // a GIF is shown as it is (so it keeps moving); anything else is cleaned up first
  if (/\.gif($|\?)/i.test(url)) {
    const img = new Image()
    img.src = url
    await img.decode()
    return { url, w: img.naturalWidth, h: img.naturalHeight }
  }
  const c = await artFrom(url)
  return { url: asUrl(c), w: c.width, h: c.height, canvas: c }
}

async function load() {
  try {
    const meadowFile = fileFor(top, 'meadow')
    const tileFile = fileFor(top, 'meadow-tile')
    if (meadowFile || tileFile) changed({ meadow: { ...(await picture(meadowFile ?? tileFile)), tile: !meadowFile } })
    const nightFile = fileFor(top, 'meadow-night')
    if (nightFile) changed({ night: { ...(await picture(nightFile)), tile: !meadowFile && !!tileFile } })

    const out = {}
    const base = fileFor(sheep, 'sheep')
    const basePic = base ? await picture(base) : null
    for (const [colour, dye] of Object.entries(SHEEP_COLORS)) {
      const own = fileFor(sheep, colour)
      if (own) out[colour] = await picture(own)
      else if (basePic?.canvas) out[colour] = { url: asUrl(tinted(basePic.canvas, dye)), w: basePic.w, h: basePic.h }
      else if (basePic) out[colour] = basePic // a GIF can't be tinted: every colour uses it
    }
    if (Object.keys(out).length) changed({ sheep: out })
  } catch (err) {
    console.error('[friends art] could not load your art:', err)
  }
}
load()

const subscribe = (l) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

/** Your art, as it loads (null / {} where you haven't drawn any). */
export const useFriendsArt = () => useSyncExternalStore(subscribe, () => art)
