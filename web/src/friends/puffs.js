// The sheep in friends mode, seen from high in the sky: little cloud puffs of
// wool with a dark face poking out. Each colour is drawn once as pixel art.
// (`fleece`: a pattern from fleece.js over the wool; `wool` is its main colour.)
// The API has the same list (COLORS in api/src/friends/barn.js).

export const SHEEP_COLORS = {
  white: { name: 'Snow', wool: '#f6f3ec' },
  cream: { name: 'Cream', wool: '#f3dfae' },
  grey: { name: 'Pebble', wool: '#b4b3bd' },
  charcoal: { name: 'Coal', wool: '#5d5b68' },
  pink: { name: 'Candy', wool: '#f7aacb' },
  sky: { name: 'Sky', wool: '#a3d2f6' },
  mint: { name: 'Mint', wool: '#a2e4bd' },
  lilac: { name: 'Lilac', wool: '#c9abf2' },
  butter: { name: 'Butter', wool: '#f7e17e' },
  peach: { name: 'Peach', wool: '#f9bb8e' },
  cocoa: { name: 'Cocoa', wool: '#b98867' },
  berry: { name: 'Berry', wool: '#e56d90' },
  clover: { name: 'Clover', wool: '#7cc46a' },
  atlantic: { name: 'Atlantic', wool: '#4fb3c4', fleece: 'waves' },
  heather: { name: 'Heather', wool: '#9a68b8', fleece: 'heather' },
  speckle: { name: 'Speckle', wool: '#f6f0e2', fleece: 'speckle' },
  raddle: { name: 'Raddle', wool: '#f6f3ec', fleece: 'raddle' },
  jacob: { name: 'Jacob', wool: '#fbf5e6', fleece: 'jacob' },
  turf: { name: 'Turf', wool: '#74503a', fleece: 'turf' },
  sunset: { name: 'Sunset', wool: '#ff8a6a', fleece: 'sunset' },
  tricolour: { name: 'Tricolour', wool: '#fbf8ee', fleece: 'tricolour' },
  starry: { name: 'Starry', wool: '#454a94', fleece: 'starry' },
  rainbow: { name: 'Rainbow', wool: '#7fd08a', fleece: 'rainbow' },
  gold: { name: 'Golden', wool: '#ffc933', fleece: 'gold' },
}

const W = 18
const H = 14
// the puff: overlapping blobs of wool (x, y, radius)
const BLOBS = [
  [5, 7, 4],
  [9, 5, 4.2],
  [12, 7.5, 4],
  [8, 9, 4],
  [4.5, 9.5, 3],
]

function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16)
  const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(f > 1 ? v + (255 - v) * (f - 1) : v * f))
  return `rgb(${c.join(',')})`
}

const cache = new Map()

/** A data URL of the puff in a colour (18x14 pixels: scale it up with pixelated rendering). */
export function puffUrl(color) {
  if (cache.has(color)) return cache.get(color)
  const wool = SHEEP_COLORS[color]?.wool ?? SHEEP_COLORS.white.wool
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const g = c.getContext('2d')
  const inside = (x, y) => BLOBS.some(([bx, by, r]) => (x + 0.5 - bx) ** 2 + (y + 0.5 - by) ** 2 <= r * r)
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (inside(x, y)) {
        // lit from the top left: shadow on the lower right edge, highlight on top
        const edgeLow = !inside(x + 1, y + 1)
        const edgeHigh = !inside(x - 1, y - 1)
        g.fillStyle = edgeLow ? shade(wool, 0.78) : edgeHigh ? shade(wool, 1.35) : wool
        g.fillRect(x, y, 1, 1)
      } else if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => inside(x + dx, y + dy))) {
        g.fillStyle = '#2a1d3a' // outline
        g.fillRect(x, y, 1, 1)
      }
    }
  }
  // the face, poking out on the right, with two ears
  g.fillStyle = '#2a1d3a'
  g.fillRect(15, 5, 3, 5)
  g.fillRect(14, 4, 1, 1)
  g.fillRect(14, 10, 1, 1)
  g.fillStyle = '#3a3346'
  g.fillRect(16, 6, 1, 3)
  g.fillStyle = '#fff6d8'
  g.fillRect(16, 6, 1, 1) // a glint in the eye
  const url = c.toDataURL()
  cache.set(color, url)
  return url
}
