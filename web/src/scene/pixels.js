// Small helpers for building pixel art in code.

// Seeded random so the landscape is the same on every load.
export function seeded(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// Stable hash of integer coordinates -> [0, 1).
export function hash(x, y = 0, seed = 0) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 2147483647)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

// 4x4 ordered (Bayer) dither: true means "use the second colour" for a
// blend amount t in [0, 1]. This is what gives gradients the pixel-art look.
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]
export const dither = (x, y, t) => t > (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16

// '#rrggbb' -> 32-bit pixel for a Uint32Array view of ImageData (RGBA bytes,
// little-endian, which is every browser that runs this).
export function px(hex) {
  const n = parseInt(hex.slice(1), 16)
  return (0xff << 24) | ((n & 0xff) << 16) | (n & 0xff00) | (n >> 16)
}

export function canvas(w, h) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}

// Fill a canvas pixel by pixel: colourAt(x, y) returns a px() value or 0.
// `read`: it'll be read again, so keep it where that's quick (not on the graphics chip).
export function paint(w, h, colourAt, read = false) {
  const c = canvas(w, h)
  const g = c.getContext('2d', { willReadFrequently: read })
  const img = g.createImageData(w, h)
  const out = new Uint32Array(img.data.buffer)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) out[y * w + x] = colourAt(x, y) || 0
  }
  g.putImageData(img, 0, 0)
  return c
}

// Sprite from rows of characters + palette ('.' = transparent).
export function sprite(rows, palette) {
  const cache = {}
  for (const [k, v] of Object.entries(palette)) cache[k] = px(v)
  return paint(rows[0].length, rows.length, (x, y) => cache[rows[y][x]] ?? 0)
}

export function flipped(src) {
  const c = canvas(src.width, src.height)
  const g = c.getContext('2d')
  g.translate(src.width, 0)
  g.scale(-1, 1)
  g.drawImage(src, 0, 0)
  return c
}

// Smooth looping 1D noise: a sum of sine waves whose frequencies are whole
// numbers of cycles per `period`, so it wraps seamlessly. Roughly [-1, 1].
export function loopNoise(period, rand, waves) {
  const terms = waves.map(([cycles, amp]) => ({ cycles, amp, phase: rand() * Math.PI * 2 }))
  const total = terms.reduce((s, t) => s + t.amp, 0)
  const out = new Float32Array(period)
  for (let x = 0; x < period; x++) {
    let v = 0
    for (const t of terms) v += t.amp * Math.sin((Math.PI * 2 * t.cycles * x) / period + t.phase)
    out[x] = v / total
  }
  return out
}

/** Like paint(), with '#rrggbb' colours (or null for nothing). */
export function draw(w, h, colourAt, read = false) {
  const seen = new Map()
  let last = null // (mostly the same colour as the pixel before)
  let is = 0
  return paint(w, h, (x, y) => {
    const hex = colourAt(x, y)
    if (!hex) return 0
    if (hex === last) return is
    last = hex
    is = seen.get(hex)
    if (is === undefined) seen.set(hex, (is = px(hex)))
    return is
  }, read)
}

/** A picture with a one-pixel outline round whatever is drawn in it (it needs a pixel to spare on each side). */
export function outlined(src, colour = '#000000') {
  const g = src.getContext('2d', { willReadFrequently: true })
  const { width: w, height: h } = src
  const a = g.getImageData(0, 0, w, h).data
  const on = (x, y) => x >= 0 && y >= 0 && x < w && y < h && a[(y * w + x) * 4 + 3] > 0
  g.fillStyle = colour
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) if (!on(x, y) && (on(x - 1, y) || on(x + 1, y) || on(x, y - 1) || on(x, y + 1))) g.fillRect(x, y, 1, 1)
  return src
}

/** Smooth random blotches, 0..1, about `size` pixels across. */
export function blotch(x, y, size, seed) {
  const gx = Math.floor(x / size)
  const gy = Math.floor(y / size)
  const ease = (t) => t * t * (3 - 2 * t)
  const tx = ease(x / size - gx)
  const ty = ease(y / size - gy)
  const at = (i, j) => hash(gx + i, gy + j, seed)
  return (at(0, 0) * (1 - tx) + at(1, 0) * tx) * (1 - ty) + (at(0, 1) * (1 - tx) + at(1, 1) * tx) * ty
}
