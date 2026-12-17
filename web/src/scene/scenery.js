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
// Pixel art can be saved at any whole-number size (1x, 2x, 4x like Piskel's
// export): it's shrunk back to one art pixel per pixel.
import { canvas, flipped } from './pixels'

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
async function artFrom(url) {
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

let cached = null

/** { layers: { farHills: canvas, ... }, sheep: { near: [...breeds], far: [...] } }, only what you've drawn */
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
    return { layers, sheep }
  })().catch((err) => {
    console.error('[scenery] could not load your art:', err)
    return { layers: {}, sheep: {} }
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
