import { canvas, flipped, paint, px, seeded, sprite } from './pixels'

// ---- background sheep -------------------------------------------------------
// Two breeds from the inspo photos: white-faced and Irish blackface.
const WOOL = { w: '#f4f4ee', s: '#cfcfc4', k: '#2b2b2b' }
const FACES = ['#d9c7a5', '#2b2b2b']

// facing right; 'f' = face
const NEAR_SHEEP = {
  look: ['.wwwww.....', 'wwwwwwww.ff', 'wwwwwwwwfff', 'swwwwwwws..', '.ssssssss..', '.k.k..k.k..'],
  graze: ['.wwwww.....', 'wwwwwwww...', 'wwwwwwwwff.', 'swwwwwwwfff', '.ssssssssf.', '.k.k..k.k..'],
  step: ['.wwwww.....', 'wwwwwwww.ff', 'wwwwwwwwfff', 'swwwwwwws..', '.ssssssss..', '..k.k.k..k.'],
}
const FAR_SHEEP = {
  look: ['.www..', 'wwwwff', 'swwws.', '.k..k.'],
  graze: ['.www..', 'wwww..', 'swwwff', '.k..k.'],
  step: ['.www..', 'wwwwff', 'swwws.', '..kk..'],
}

let hillSheep = null
/** One of the hills' little sheep, as a picture for the page. */
export const hillSheepUrl = () => (hillSheep ??= sprite(NEAR_SHEEP.look, { ...WOOL, f: FACES[1] }).toDataURL())

function sheepSet(shapes) {
  return FACES.map((face) => {
    const right = Object.fromEntries(
      Object.entries(shapes).map(([pose, rows]) => [pose, sprite(rows, { ...WOOL, f: face })]),
    )
    const left = Object.fromEntries(Object.entries(right).map(([pose, c]) => [pose, flipped(c)]))
    return { 1: right, [-1]: left }
  })
}

// ---- fence (post and rail) --------------------------------------------------
function fence() {
  const w = 20
  const h = 16
  const c = canvas(w, h)
  const g = c.getContext('2d')
  const rect = (colour, x, y, rw, rh) => {
    g.fillStyle = colour
    g.fillRect(x, y, rw, rh)
  }
  for (const y of [4, 10]) {
    rect('#3b2a1a', 0, y - 1, w, 4)
    rect('#8b6239', 0, y, w, 2)
    rect('#a87b4c', 0, y, w, 1)
  }
  for (const x of [2, 15]) {
    rect('#3b2a1a', x - 1, 0, 4, h)
    rect('#7a5530', x, 1, 2, h - 1)
    rect('#a87b4c', x, 1, 1, h - 1)
  }
  return c
}

// ---- ruined abbey (inspo6) --------------------------------------------------
const RUIN = sprite(
  [
    '........kkkkkk..........',
    '........kgGgGk..........',
    '........kGgGgk....k.....',
    '........kgkkgk...kgk....',
    '...k....kgkkgk..kgGgk...',
    '..kgk...kGgGgk.kgGgGgk..',
    '.kgGgk..kgGgGkkgGgkgGgk.',
    'kgGkGgk.kGgGgkgGgkkkgGgk',
    'kGgkgGkkkgkkgkGgGkkkGgGk',
    'kgGgGgGgkgkkgkgGgGgGgGgk',
    'kGgGgGgGkGgGgkGgGgGgGgGk',
    'kgGgGkkkkgGgGkgGkkkgGgGk',
    'kGgGkkkkkGgGgkGgkkkGgGgk',
    'kkkkkkkkkkkkkkkkkkkkkkkk',
  ],
  { k: '#4a4a44', g: '#8b8b80', G: '#a3a397' },
)

// ---- plants -----------------------------------------------------------------
// A round bush in two sway frames (top half leans one pixel).
function bush(rand, w, h, leaf, leafDark, bloom, bloomChance) {
  const frames = [0, 1].map((lean) =>
    paint(w + 1, h, (x, y) => {
      const shift = y < h / 2 ? lean : 0
      const bx = x - shift
      const dx = (bx - (w - 1) / 2) / (w / 2)
      const dy = (y - (h - 1)) / h
      if (dx * dx + dy * dy > 1 || bx < 0 || bx >= w) return 0
      if (bloomChance && y === 0) return px(bloom) // a solid cap of flowers
      return px(y >= h * 0.6 ? leafDark : leaf)
    }),
  )
  return frames
}

function tuft(rand, h) {
  const blades = 3 + ((rand() * 3) | 0)
  const heights = Array.from({ length: blades }, () => 2 + ((rand() * (h - 1)) | 0))
  const w = blades * 2 + 1
  return [0, 1].map((lean) =>
    paint(w + 1, h, (x, y) => {
      for (let b = 0; b < blades; b++) {
        const top = h - heights[b]
        const bx = b * 2 + 1 + (y < top + heights[b] / 2 ? lean : 0)
        if (x === bx && y >= top) return px(y === top ? '#9fe070' : y > h - 2 ? '#3f8a2a' : '#5fb83c')
      }
      return 0
    }),
  )
}

// ---- clouds -----------------------------------------------------------------
// Cloud colours at each time of day (same order as SKIES in world.js):
// [top, body, underside]. At sunset the sun is below the clouds, so their
// bellies glow gold and their tops turn purple.
export const CLOUD_TONES = [
  ['#fff4ec', '#fbdcd8', '#d8b4cc'], // dawn
  ['#ffffff', '#f6f9ff', '#c8dcf4'], // morning
  ['#ffffff', '#ffffff', '#c8dcf4'], // midday
  ['#fffaf0', '#fff0dc', '#d4d6e6'], // afternoon
  ['#fff0d0', '#ffcfa0', '#ff9c78'], // golden hour
  ['#9c5296', '#ff7c78', '#ffc650'], // sunset
  ['#4a5890', '#38467c', '#2a3462'], // night
].map((tones) => tones.map(px))

// Paints one cloud shape in every time of day's colours. zone(x, y) gives
// 0 (outside), 1 top, 2 body, 3 underside.
function toned(w, h, zone) {
  const zones = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) zones[y * w + x] = zone(x, y)
  return CLOUD_TONES.map((tones) => paint(w, h, (x, y) => {
    const z = zones[y * w + x]
    return z ? tones[z - 1] : 0
  }))
}

function cloud(rand) {
  const w = 28 + ((rand() * 34) | 0)
  const h = 10 + ((rand() * 8) | 0)
  const puffs = Array.from({ length: 4 + ((rand() * 4) | 0) }, () => {
    const r = 3 + rand() * (h * 0.55)
    return { x: r + rand() * (w - 2 * r), y: h - r * (0.6 + rand() * 0.4), r }
  })
  const inside = (x, y) => puffs.some((p) => (x - p.x) ** 2 + ((y - p.y) * 1.2) ** 2 <= p.r * p.r)
  return toned(w, h, (x, y) => {
    if (!inside(x, y)) return 0
    if (y / h > 0.72) return 3
    // the top edge of each puff catches the light
    return !inside(x, y - 2) ? 1 : 2
  })
}

// Long flat wisps of low cloud that drift across the mountains (inspo5/6).
function mistWisp(rand) {
  const w = 40 + ((rand() * 50) | 0)
  const h = 4 + ((rand() * 4) | 0)
  const puffs = Array.from({ length: 6 + ((rand() * 5) | 0) }, () => {
    const r = 2 + rand() * (h * 0.6)
    return { x: r + rand() * (w - 2 * r), y: h - r * (0.5 + rand() * 0.5), r }
  })
  return toned(w, h, (x, y) => {
    if (!puffs.some((p) => ((x - p.x) / 2) ** 2 + (y - p.y) ** 2 <= p.r * p.r)) return 0
    return y > h * 0.6 ? 3 : 2
  })
}

export function makeSprites() {
  const rand = seeded(7)
  return {
    nearSheep: sheepSet(NEAR_SHEEP),
    farSheep: sheepSet(FAR_SHEEP),
    fence: fence(),
    smallFence: sprite(
      ['k..k..k..k', 'lkklkklkkl', 'k..k..k..k', 'lkklkklkkl', 'k..k..k..k'],
      { k: '#5a3e24', l: '#8b6239' },
    ),
    ruin: RUIN,
    gorse: Array.from({ length: 3 }, () => bush(rand, 7 + ((rand() * 5) | 0), 5 + ((rand() * 3) | 0), '#3c9a2e', '#2a7a22', '#ffd23a', 0.35)),
    heather: Array.from({ length: 3 }, () => bush(rand, 5 + ((rand() * 4) | 0), 3 + ((rand() * 2) | 0), '#a05ac0', '#7a3c98', '#e7a0ff', 0.4)),
    smallGorse: Array.from({ length: 3 }, () => bush(rand, 4 + ((rand() * 3) | 0), 3, '#3c9a2e', '#2a7a22', '#ffd23a', 0.3)),
    tufts: Array.from({ length: 4 }, () => tuft(rand, 5 + ((rand() * 5) | 0))),
    clouds: Array.from({ length: 6 }, () => cloud(rand)),
    mist: Array.from({ length: 4 }, () => mistWisp(rand)),
  }
}

let shared = null
/** The same, one set between the farm and the party's green (the title changes its own: Pasture.jsx). */
export const spritesHere = () => (shared ??= makeSprites())
