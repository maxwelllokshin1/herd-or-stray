// Your own art for the background, read from assets/scenery/. Anything you
// leave out is drawn by the game as before. See assets/scenery/README.md.
//
//   assets/scenery/far-mountains.png     back to front: the snowy range,
//   assets/scenery/near-mountains.png    the green mountains, the patchwork
//   assets/scenery/far-hills.png         fields, the green hill the line of
//   assets/scenery/mid-hills.png         sheep jumps over, and the meadow you
//   assets/scenery/meadow.png            play on
//
//   assets/scenery/hill-sheep/near/<breed>/{look,step,graze}.png   the sheep
//   assets/scenery/hill-sheep/far/<breed>/{look,step,graze}.png    on the hills
//
//   assets/scenery/castles/*.png     castles, scattered over the far and mid hills
//   assets/scenery/flowers/*.gif     flowers (a GIF plays; a PNG stands still),
//                                    mostly on the meadow, some half size on
//                                    the mid hills
//
// Pixel art can be saved at any whole-number size (1x, 2x, 4x like Piskel's
// export): it's shrunk back to one art pixel per pixel.
import { canvas, flipped } from './pixels'
import { boundsOf } from './spriteFolders'
import { gifFrames } from './gif'

export const LAYERS = {
  'far-mountains': 'farMountains',
  'near-mountains': 'nearMountains',
  'far-hills': 'farHills',
  'mid-hills': 'midHills',
  meadow: 'meadow',
}
// Draw layers about 220 art pixels tall: row 176 (counting from 0 at the top)
// is where the meadow's grass starts, and it always lands on the meadow line.
export const DESIGN_GROUND = 176
const POSES = ['look', 'step', 'graze']

const layerFiles = import.meta.glob('../assets/scenery/*.png', { eager: true, query: '?url', import: 'default' })
const sheepFiles = import.meta.glob('../assets/scenery/hill-sheep/**/*.png', { eager: true, query: '?url', import: 'default' })
const castleFiles = import.meta.glob('../assets/scenery/castles/*.png', { eager: true, query: '?url', import: 'default' })
const flowerFiles = import.meta.glob('../assets/scenery/flowers/*.{gif,png}', { eager: true, query: '?url', import: 'default' })

const loadImage = (url) =>
  new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = reject
    img.src = url
  })

// The biggest block size the picture is made of (4 for art saved at 4x).
function blockSize(data, w, h) {
  const same = (a, b) => data[a] === data[b] && data[a + 1] === data[b + 1] && data[a + 2] === data[b + 2] && data[a + 3] === data[b + 3]
  for (const s of [8, 6, 5, 4, 3, 2]) {
    if (w % s || h % s) continue
    let ok = true
    for (let y = 0; y < h && ok; y++) {
      for (let x = 0; x < w && ok; x++) {
        const corner = ((y - (y % s)) * w + (x - (x % s))) * 4
        if (!same((y * w + x) * 4, corner)) ok = false
      }
    }
    if (ok) return s
  }
  return 1
}

/** The picture at one art pixel per pixel. */
export async function artFrom(url) {
  const img = await loadImage(url)
  const full = canvas(img.width, img.height)
  const g = full.getContext('2d', { willReadFrequently: true })
  g.drawImage(img, 0, 0)
  const s = blockSize(g.getImageData(0, 0, img.width, img.height).data, img.width, img.height)
  if (s === 1) return full
  const out = canvas(img.width / s, img.height / s)
  const o = out.getContext('2d')
  o.imageSmoothingEnabled = false
  o.drawImage(full, 0, 0, out.width, out.height)
  return out
}

// a picture's frames at one art pixel per pixel, cropped to what's drawn in any of them
function cleaned(frames) {
  const s = Math.min(
    ...frames.map((f) => blockSize(f.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, f.width, f.height).data, f.width, f.height)),
  )
  const small = frames.map((f) => {
    const o = canvas(f.width / s, f.height / s)
    const g = o.getContext('2d')
    g.imageSmoothingEnabled = false
    g.drawImage(f, 0, 0, o.width, o.height)
    return o
  })
  const box = boundsOf(small)
  return small.map((f) => {
    const o = canvas(box.w, box.h)
    o.getContext('2d').drawImage(f, box.x, box.y, box.w, box.h, 0, 0, box.w, box.h)
    return o
  })
}

// half size (the flowers)
export function halved(f) {
  const o = canvas(Math.max(1, Math.round(f.width / 2)), Math.max(1, Math.round(f.height / 2)))
  const g = o.getContext('2d')
  g.imageSmoothingEnabled = false
  g.drawImage(f, 0, 0, o.width, o.height)
  return o
}

/**
 * A flower: { frames, ms (per frame), small }. Flowers are drawn at half the
 * size they're drawn in the file (frames, on the meadow), and the mid hills'
 * at half that again (small).
 */
async function flowerFrom(url) {
  if (/\.gif($|\?)/i.test(url)) {
    const gif = await gifFrames(url)
    const frames = cleaned(gif.map((g) => g.frame)).map(halved)
    return { frames, ms: gif.map((g) => g.ms), small: frames.map(halved) }
  }
  const frame = halved(cleaned([await artFrom(url)])[0])
  return { frames: [frame], ms: [1000], small: [halved(frame)] }
}

/** The frame a flower shows `ms` into its loop. */
export function flowerFrame(flower, ms, small = false) {
  const total = flower.ms.reduce((a, b) => a + b, 0)
  let t = ms % total
  let i = 0
  while (t >= flower.ms[i] && i < flower.ms.length - 1) t -= flower.ms[i++]
  return (small ? flower.small : flower.frames)[i]
}

const peaks = new WeakMap()
/** The highest point of a picture: { x, y }. */
export function peakOf(img) {
  if (!peaks.has(img)) {
    const { width: w, height: h } = img
    const a = img.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data
    let i = 3
    while (i < a.length && a[i] < 200) i += 4
    const y = Math.floor(i / 4 / w)
    const from = (i >> 2) % w
    let to = from
    while (to + 1 < w && a[(y * w + to + 1) * 4 + 3] >= 200) to++
    peaks.set(img, { x: (from + to) >> 1, y })
  }
  return peaks.get(img)
}

let cached = null

/**
 * { layers: { farHills: canvas, ... }, sheep: { near: [...breeds], far: [...] },
 *   castles: [canvas], flowers: [flower] }, only what you've drawn
 */
export function loadScenery() {
  cached ??= (async () => {
    const layers = {}
    for (const [path, url] of Object.entries(layerFiles)) {
      const key = LAYERS[path.split('/').pop().replace(/\.png$/i, '')]
      if (key) layers[key] = await artFrom(url)
    }
    const sheep = {}
    for (const size of ['near', 'far']) {
      // each folder inside near/ or far/ is a breed (or just the files, for one breed)
      const byBreed = new Map()
      for (const [path, url] of Object.entries(sheepFiles)) {
        const rest = path.split(`/hill-sheep/${size}/`)[1]
        if (!rest) continue
        const parts = rest.split('/')
        const pose = parts.pop().replace(/\.png$/i, '')
        if (!POSES.includes(pose)) continue
        const breed = parts.join('/') || '.'
        if (!byBreed.has(breed)) byBreed.set(breed, {})
        byBreed.get(breed)[pose] = await artFrom(url)
      }
      const breeds = [...byBreed.values()]
        .filter((b) => POSES.every((p) => b[p]))
        .map((right) => ({ 1: right, [-1]: Object.fromEntries(POSES.map((p) => [p, flipped(right[p])])) }))
      if (breeds.length) sheep[size] = breeds
    }
    const castles = []
    for (const url of Object.values(castleFiles)) castles.push(cleaned([await artFrom(url)])[0])
    const flowers = []
    for (const url of Object.values(flowerFiles)) {
      try {
        flowers.push(await flowerFrom(url))
      } catch (err) {
        console.error('[scenery] could not read a flower:', url, err)
      }
    }
    return { layers, sheep, castles, flowers }
  })().catch((err) => {
    console.error('[scenery] could not load your art:', err)
    return { layers: {}, sheep: {}, castles: [], flowers: [] }
  })
  return cached
}

/**
 * A layer from your art, in the same shape as the game's own: { canvas,
 * period, speed, surface } where surface[x] is the top of the land at x. It's
 * lined up so its DESIGN_GROUND row sits on the meadow line, repeated
 * sideways to fill the screen, and its bottom row carried down to the bottom
 * of the screen.
 */
export function customLayer(art, W, H, groundY, speed) {
  const period = Math.max(W, art.width)
  const top = groundY - DESIGN_GROUND
  const c = canvas(period, H)
  const g = c.getContext('2d', { willReadFrequently: true })
  for (let x = 0; x < period; x += art.width) {
    g.drawImage(art, x, top)
    const below = top + art.height
    if (below < H) g.drawImage(art, 0, art.height - 1, art.width, 1, x, below, art.width, H - below)
  }
  const data = g.getImageData(0, 0, period, H).data
  const surface = new Float32Array(period)
  for (let x = 0; x < period; x++) {
    let y = 0
    while (y < H && data[(y * period + x) * 4 + 3] === 0) y++
    surface[x] = y
  }
  return { canvas: c, period, speed, surface }
}
