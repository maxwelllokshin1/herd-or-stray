// The landscapes. The daily's comes from its theme (daily/themes.js);
// Unlimited's walk passes through them all: a new one every
// LANDSCAPE_EVERY questions, round and round. Each is the same painted
// countryside (world.js, or your own art) recoloured: the greens and the
// fields change, the sky, stone and snowy peaks stay as they are.
import { canvas } from './pixels'

export const LANDSCAPE_EVERY = 12 // two nights

const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v))
const green = (h) => h >= 60 && h <= 175
const fieldYellow = (h) => h >= 38 && h < 60

export const BIOMES = [
  { name: 'Green Meadow', emoji: '🌿', recolor: null },
  {
    name: 'Golden Fields',
    emoji: '🌾',
    recolor: (h, s, l) => (green(h) || fieldYellow(h) ? [36 + (h - 38) * 0.12, clamp(s * 1.05), clamp(l * 1.02)] : null),
  },
  {
    name: 'Heather Moor',
    emoji: '💜',
    // brown, mossy moorland with heather in the fields
    recolor: (h, s, l) =>
      green(h) ? (l > 0.45 ? [300, clamp(s * 0.3), clamp(l * 0.9)] : [70, clamp(s * 0.35), clamp(l * 0.85)]) : fieldYellow(h) ? [290, s * 0.45, l * 0.8] : null,
  },
  {
    name: 'Snowy Hills',
    emoji: '❄️',
    recolor: (h, s, l) => (green(h) || fieldYellow(h) ? [212, clamp(s * 0.22), clamp(0.74 + l * 0.24)] : null),
  },
  {
    name: 'Blossom Valley',
    emoji: '🌸',
    recolor: (h, s, l) => (fieldYellow(h) ? [336, 0.62, clamp(0.72 + l * 0.12)] : green(h) ? [h - 14, clamp(s * 0.95), clamp(l * 1.07)] : null),
  },
]

export const biomeAt = (i) => BIOMES[((i % BIOMES.length) + BIOMES.length) % BIOMES.length]

function toHsl(r, g, b) {
  r /= 255
  g /= 255
  b /= 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  if (max === min) return [0, 0, l]
  const d = max - min
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [h * 60, s, l]
}

function toRgb(h, s, l) {
  h = (((h % 360) + 360) % 360) / 360
  if (!s) return [l * 255, l * 255, l * 255]
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s
  const p = 2 * l - q
  const f = (t) => {
    t = (t + 1) % 1
    if (t < 1 / 6) return p + (q - p) * 6 * t
    if (t < 1 / 2) return q
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6
    return p
  }
  return [f(h + 1 / 3) * 255, f(h) * 255, f(h - 1 / 3) * 255]
}

/** A copy of a picture in another landscape's colours (the same picture for the first one). */
export function recolored(img, biome) {
  if (!biome.recolor) return img
  const out = canvas(img.width, img.height)
  const g = out.getContext('2d', { willReadFrequently: true })
  g.drawImage(img, 0, 0)
  const data = g.getImageData(0, 0, img.width, img.height)
  const px = new Uint32Array(data.data.buffer) // (alpha, blue, green, red: see px() in pixels.js)
  const seen = new Map() // pixel art has few colours: work each one out once
  const byte = (v) => Math.max(0, Math.min(255, Math.round(v)))
  let last = 0
  let is = 0
  for (let i = 0; i < px.length; i++) {
    const was = px[i]
    if (!(was >>> 24)) continue
    if (was !== last) {
      last = was
      is = seen.get(was)
      if (is === undefined) {
        const hsl = biome.recolor(...toHsl(was & 255, (was >> 8) & 255, (was >> 16) & 255))
        const [r, gr, b] = hsl ? toRgb(...hsl).map(byte) : []
        is = hsl ? ((was & 0xff000000) | (b << 16) | (gr << 8) | r) >>> 0 : was
        seen.set(was, is)
      }
    }
    px[i] = is
  }
  g.putImageData(data, 0, 0)
  return out
}
