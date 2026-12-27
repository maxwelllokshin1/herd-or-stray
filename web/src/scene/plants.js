// Everything that grows, and the flag: drawn like the sheep are (black
// outlines, a few flat tones), different in each season, and all of it bending
// in the wind that's blowing at the Cliffs of Moher right now (climate.js).
import { climateNow, inSeason, landKey, outside } from './climate'
import { canvas, draw, hash, outlined, sprite } from './pixels'

const K = '#000000'

// ---- the wind -------------------------------------------------------------------

/** How far something at `x` leans, -3 to 3 pixels at its top: gusts cross the land one after another. `dir`: the way it blows. */
export function leanAt(x, time, dir = 1) {
  const { wind } = climateNow()
  const gust = Math.sin(time / (30 - wind * 16) - (x * dir) / 34) * (0.75 + wind * 0.9) + Math.sin(time / 67 + x / 90) * wind * 0.5
  return Math.max(-1, Math.min(3, Math.round(wind * 2 + gust))) * dir
}

const bent = new WeakMap() // picture -> itself at each lean
const ROOM = 3 // pixels to spare on each side, to lean into
/** A picture bent over by `lean` pixels at the top (its foot stays put). */
function bend(img, lean) {
  if (!bent.has(img)) bent.set(img, new Map())
  const all = bent.get(img)
  if (!all.has(lean)) {
    const { width: w, height: h } = img
    const c = canvas(w + ROOM * 2, h)
    const g = c.getContext('2d')
    for (let y = 0; y < h; y++) g.drawImage(img, 0, y, w, 1, ROOM + Math.round(lean * ((h - 1 - y) / (h - 1)) ** 1.3), y, w, 1)
    all.set(lean, c)
  }
  return all.get(lean)
}
/** Draws something standing at (x, foot), bent by the wind. `give`: how easily it bends. */
function sway(g, img, x, foot, time, dir, give = 1) {
  g.drawImage(bend(img, Math.round(leanAt(x, time, dir) * give)), Math.round(x) - ROOM, Math.round(foot) - img.height)
}

// ---- bushes -----------------------------------------------------------------------

/** Round clumps of leaf, lit from the top left. blobs: [[x, y, r]], back to front. `dots`: [colours, how many]. */
function leafy(w, h, blobs, [light, mid, dark], dots, seed, foot = null) {
  const [colours, many] = dots ?? [[], 0]
  return outlined(
    draw(w, h, (x, y) => {
      if (x < 1 || y < 1 || x > w - 2 || y > h - 2) return null
      let tone = null
      for (const [bx, by, r] of blobs) {
        const dx = (x - bx) / r
        const dy = (y - by) / r
        const inside = dx * dx + dy * dy <= 1 || (foot && Math.abs(dx) < 0.92 && dy > 0 && y <= foot)
        if (!inside) continue
        const lit = dx * 0.6 + dy
        tone = lit < -0.45 ? light : lit > 0.42 ? dark : mid
        // the edge of each clump, against the one behind
        if (dy < 0 && dx * dx + dy * dy > 0.86 && tone !== light) tone = dark
      }
      if (!tone) return null
      // (in twos, so they show)
      if (many && hash(x >> 1, y >> 1, seed) < many) return colours[Math.floor(hash(x >> 1, y >> 1, seed + 1) * colours.length)]
      return hash(x >> 1, y, seed + 2) < 0.08 ? dark : tone
    }),
    K,
  )
}
const bush = (tones, dots, seed) => leafy(26, 17, [[13, 7, 6], [7, 10, 5.5], [19, 10.5, 5.5], [13, 11, 5]], tones, dots, seed, 15)
const low = (tones, dots, seed) => leafy(20, 11, [[10, 5, 4], [5, 7, 3.6], [15, 7, 3.6], [10, 7.5, 3.5]], tones, dots, seed, 9)

const LEAF = ['#7ede46', '#4cbc2c', '#2a7a22']
const DEEP = ['#5cb43c', '#3c9a2e', '#226420']
const DULL = ['#8aa870', '#5f8450', '#3e5c3a']
const RUST = ['#f0a040', '#c8681e', '#8a4018']
const HEATH = ['#d890f0', '#a05ac0', '#6e3490']

// ---- flowers ---------------------------------------------------------------------

const STEM = ['..kgk..', '..kgkk.', 'kkkgggk', 'kgggkk.', '.kkgk..', '..kgk..']
const HEADS = {
  // a: the petals, b: the middle, d: their shade
  open: ['.kk.kk.', 'kaakaak', 'kaabaak', '.kbbbk.', 'kdabadk', 'kddkddk', '.kk.kk.'],
  cup: ['.kk.kk.', 'kaakaak', 'kaaaaak', 'kabbbak', 'kdaaadk', '.kdddk.', '..kkk..'],
  tulip: ['k..k..k', 'kakakak', 'kaaaaak', 'kaaaadk', 'kaaaddk', '.kaddk.', '..kkk..'],
  bell: ['..kkk..', '.kgggk.', 'kaakkgk', 'kaaakgk', 'kabakgk', '.kkkgk.', '...kgk.'],
}
const THIN = ['...kgk.', '...kgk.', '.k.kgk.', 'kgkkgk.', '.kggk..', '..kkk..'] // (a snowdrop's)
const bloom = (head, inks) => sprite([...HEADS[head], ...(head === 'bell' ? THIN : STEM)], { k: K, g: '#3eaa26', ...inks })
// three together, the middle one in front
function clump(kinds) {
  const c = canvas(20, 17)
  const g = c.getContext('2d')
  for (const [i, x, y] of [[0, 0, 2], [1, 12, 1], [2, 6, 4]]) g.drawImage(kinds[i % kinds.length], x, y)
  return c
}
const WHITE = { a: '#ffffff', d: '#cfd8e4', b: '#ffd23a' }
const YELLOW = { a: '#ffe04a', d: '#e8b020', b: '#ff8a00' }

const TOADSTOOLS = sprite(
  ['....kkkk.......', '..kkrrwrkk.....', '.krwrrrrrrk....', 'krrrrrwrrrrk...', 'krwrrrrrrwrkkk.', '.kkkkwwkkkkrwrk', '....kwek..krrrk', '....kwek...kwk.', '...kwwek...kwk.', '...kkkkk...kkk.'],
  { k: K, r: '#e84a2e', w: '#fff6d8', e: '#c9b890' },
)
const PUMPKIN = sprite(
  ['......kk......', '.....kgk......', '..kkkkgkkkkk..', '.koyokoyokoqk.', 'koyookooqkooqk', 'koyookooqkooqk', 'koooqkooqkoqqk', '.kooqkoqqkqqk.', '..kkkkkkkkkk..'],
  { k: K, o: '#ff8a00', y: '#ffc060', q: '#c85a10', g: '#4c9a3c' },
)
const TUFT = sprite(['....g......', 'g...g...g..', '.g..dg..g..', '.dg.dg.gd.g', '..d.dg.d.g.', '..dgddgd.d.', '...dddddd..'], { g: '#a0f064', d: '#2f8a22' })

// what grows when: [bushes, what's in flower]
const GROWS = {
  spring: () => [
    [bush(DEEP, [['#ffd23a', '#ffe88a'], 0.3], 3), low(LEAF, [['#ffffff', '#ffe0ec'], 0.2], 5), bush(LEAF, [['#f7a8c4', '#ffe0ec'], 0.26], 7)], // gorse, wood sorrel, blossom
    [clump([bloom('cup', YELLOW)]), clump([bloom('tulip', { a: '#ff6a8a', d: '#c83a62' }), bloom('tulip', { a: '#ffd23a', d: '#e09a10' })]), clump([bloom('open', { a: '#fff6b0', d: '#e6d678', b: '#ffb020' })])],
  ],
  summer: () => [
    [bush(DEEP, [['#ffd23a'], 0.12], 3), bush(LEAF, [['#e8327a', '#a05ac0'], 0.16], 9), low(HEATH, [['#f0c0ff'], 0.14], 11)], // gorse, fuchsia, heather
    [clump([bloom('open', WHITE)]), clump([bloom('cup', { a: '#ff5a3a', d: '#c02a1a', b: '#2a1d3a' })]), clump([bloom('open', { a: '#6a9cf0', d: '#3f6cc0', b: '#fff6d8' }), bloom('open', WHITE)])],
  ],
  autumn: () => [
    [bush(RUST, null, 13), low(HEATH, [['#f0c0ff'], 0.18], 11), bush(['#a8a840', '#7e8030', '#54581e'], [['#3a1e4a', '#c0243a'], 0.14], 15)], // bracken, heather, brambles
    [TOADSTOOLS, PUMPKIN, clump([bloom('open', { a: '#ffa030', d: '#c8641a', b: '#7a3a10' })])],
  ],
  winter: () => [
    [bush(['#5aa86a', '#2f7a42', '#1c5230'], [['#e84a2e'], 0.12], 17), bush(DULL, [['#ffd23a'], 0.06], 3), low(['#a890a0', '#7e6078', '#5a4056'], null, 19)], // holly, gorse, heather gone over
    [clump([bloom('bell', { a: '#ffffff', b: '#7fd05a', g: '#5cb43c' })])],
  ],
}
const grown = {}
const growing = () => {
  const { season } = climateNow()
  return (grown[season] ??= GROWS[season]())
}
let tufts = { key: null }
const tuft = () => {
  const key = landKey()
  if (tufts.key !== key) tufts = { key, img: inSeason(TUFT) }
  return tufts.img
}

/** What grows at the `i`th spot in the grass, standing at (x, foot). */
export function drawPlant(g, i, x, foot, time, dir = 1) {
  const [bushes, flowers] = growing()
  const kind = hash(i, 1, 57)
  const pick = (list) => list[Math.floor(hash(i, 2, 57) * list.length)]
  if (kind < 0.36) return sway(g, tuft(), x, foot, time, dir)
  if (kind < 0.62) return sway(g, outside(pick(bushes)), x, foot, time, dir, 0.4)
  const img = pick(flowers)
  sway(g, img, x, foot, time, dir, img === PUMPKIN || img === TOADSTOOLS ? 0 : 0.8)
}

// on the hills: the same bushes from far off, too small for an outline
const far = {}
export function drawFarPlant(g, i, x, foot) {
  const { season } = climateNow()
  far[season] ??= {
    spring: [['#4c9a3c', '#2a7a22', '#ffd23a'], ['#5cb43c', '#2a7a22', '#ffd0e0']],
    summer: [['#4c9a3c', '#2a7a22', '#ffd23a'], ['#a05ac0', '#6e3490', '#d890f0']],
    autumn: [['#c8681e', '#8a4018', '#f0a040'], ['#a05ac0', '#6e3490', '#d890f0']],
    winter: [['#4a7048', '#2f5238', '#6a9468'], ['#7e6078', '#5a4056', '#a890a0']],
  }[season].map(([m, d, l]) => sprite(['..lll...', '.lmmmlm.', 'mmmmmmmd', 'mddmmddd', '.dddddd.'], { l, m, d }))
  const img = far[season][i % 2]
  g.drawImage(img, Math.round(x), Math.round(foot) - img.height)
}

// ---- trees -----------------------------------------------------------------------

const TREE = { w: 46, h: 56 }
const CROWNS = [
  [[23, 13, 11], [12, 21, 10], [34, 21, 10], [23, 25, 11]],
  [[20, 12, 10], [32, 17, 10], [11, 22, 9], [25, 26, 12]],
]
const CROWN_TONES = {
  spring: [['#ffe6f0', '#f7a8c4', '#d06a94'], [['#ffffff'], 0.12]], // cherry blossom
  summer: [['#8ae04e', '#4cb030', '#2a7a22'], null],
  autumn: [['#ffc048', '#e8781e', '#a8421a'], [['#ffd86a', '#c8381e'], 0.12]],
}
const BARK = ['#a87b4c', '#7a5530', '#54381e']

function trunk(g, bare, seed) {
  // each branch, as squares along a line: under them all in black, then the wood
  const lines = [[23, 54, 23, 30, 5], [23, 36, 13, 24, 3], [23, 34, 33, 23, 3]]
  if (bare)
    lines.push([23, 31, 22 + (seed % 3), 8, 3], [13, 25, 5, 15, 2], [14, 25, 14, 9, 2], [33, 24, 41, 14, 2], [32, 24, 31, 8, 2], [22, 20, 17, 7, 1], [23, 18, 28, 5, 1], [6, 16, 2, 13, 1], [40, 15, 44, 9, 1], [14, 15, 9, 8, 1], [31, 15, 37, 7, 1])
  const along = ([x0, y0, x1, y1, w], paint) => {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))
    for (let i = 0; i <= n; i++) paint(Math.round(x0 + ((x1 - x0) * i) / n - w / 2), Math.round(y0 + ((y1 - y0) * i) / n), w)
  }
  g.fillStyle = K
  for (const l of lines) along(l, (x, y, w) => g.fillRect(x - 1, y - 1, w + 2, 3))
  g.fillRect(17, 52, 12, 3)
  for (const l of lines)
    along(l, (x, y, w) => {
      g.fillStyle = BARK[1]
      g.fillRect(x, y, w, 1)
      if (w < 3) return
      g.fillStyle = BARK[0]
      g.fillRect(x, y, 1, 1)
      g.fillStyle = BARK[2]
      g.fillRect(x + w - 1, y, 1, 1)
    })
  g.fillStyle = BARK[1]
  g.fillRect(18, 53, 10, 1)
}
const trees = {}
/** A tree at (x, foot), x its trunk: in blossom, in leaf, turning, or bare. */
export function drawTree(g, i, x, foot, time, dir = 1) {
  const { season } = climateNow()
  const key = `${season}${i % 2}`
  if (!trees[key]) {
    const c = canvas(TREE.w, TREE.h)
    const cg = c.getContext('2d')
    trunk(cg, season === 'winter', i)
    if (season !== 'winter') cg.drawImage(leafy(TREE.w, 40, CROWNS[i % 2], ...CROWN_TONES[season], 21 + (i % 2)), 0, 0)
    trees[key] = c
  }
  sway(g, outside(trees[key]), x - 23, foot, time, dir, 0.8)
}

// ---- the flag --------------------------------------------------------------------

const TRICOLOUR = ['#169b62', '#ffffff', '#ff883e']
/** Ireland's flag on its pole at (x, foot): hanging in a calm, straight out in a gale. */
export function drawFlag(g, x, foot, time, dir = 1, tall = 44) {
  const { wind } = climateNow()
  x = Math.round(x)
  const top = Math.round(foot) - tall
  g.fillStyle = K
  g.fillRect(x - 1, top - 2, 4, tall + 2)
  g.fillStyle = '#d0d0d0'
  g.fillRect(x, top, 2, tall - 1)
  g.fillStyle = '#ffd23a'
  g.fillRect(x, top - 1, 2, 2)
  const out = 0.35 + 0.65 * Math.min(1, wind * 1.7) // how far it's blown out from the pole
  const cols = new Map()
  for (let i = 0; i < 24; i++) {
    const at = Math.floor(i * out)
    const wave = Math.sin(time / (11 - wind * 6) - i / 3.4) * (i / 24) * (0.8 + wind * 1.6)
    cols.set(at, { y: Math.round(top + 2 + i * (1 - out) * 0.9 + wave), colour: TRICOLOUR[Math.floor(i / 8)], shade: Math.cos(time / (11 - wind * 6) - i / 3.4) > 0.55 })
  }
  const px = (at) => (dir > 0 ? x + 3 + at : x - 2 - at)
  g.fillStyle = K
  for (const [at, c] of cols) g.fillRect(px(at) - 1, c.y - 1, 3, 15)
  for (const [at, c] of cols) {
    g.fillStyle = c.colour
    g.fillRect(px(at), c.y, 1, 13)
    if (!c.shade) continue
    g.fillStyle = 'rgba(30,20,60,0.2)'
    g.fillRect(px(at), c.y, 1, 13)
  }
}
/** A little pennant on top of a castle. (x, y): the top of its stones. */
export function drawPennant(g, x, y, time, dir = 1) {
  const { wind } = climateNow()
  x = Math.round(x)
  y = Math.round(y)
  g.fillStyle = K
  g.fillRect(x, y - 10, 1, 11)
  const droop = wind < 0.15 ? 0.5 : 0
  for (let i = 0; i < 7; i++) {
    const h = 5 - Math.floor(i * 0.7)
    const yy = y - 10 + Math.round(i * droop + Math.sin(time / (9 - wind * 5) - i / 1.6) * (i / 6) * 1.3) + Math.floor((5 - h) / 2)
    g.fillStyle = i % 7 < 3 ? '#e84a2e' : '#c02a1a'
    g.fillRect(dir > 0 ? x + 1 + i : x - 1 - i, yy, 1, Math.max(1, h))
  }
}
