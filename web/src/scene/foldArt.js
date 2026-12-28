// The farm you visit: a field at the edge of the Cliffs of Moher, in the same
// flat colours and square pixels as the title's countryside (sprites.js,
// world.js), with a ring of stone for the flock to come home to. Painted by day;
// the evening comes over it as light (daylight.js), as it does in the daily.
// Also the shepherd's crook that takes the place of the mouse pointer.
import { climateNow, inSeason, landKey, outside } from './climate'
import { blotch, canvas, draw, hash, outlined, sprite } from './pixels'
import { kept } from './warm'

const K = '#000000' // the outline your sprites have
const STONE = ['#8c8c8c', '#7a7a7a', '#9a9a9a', '#6e6e6e'] // ...and your castles' stone
const MORTAR = '#4a4a4a'
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n))

/** How far down the field starts: the sky, the cliffs and the sea are above it. */
export const fieldTop = (H) => Math.round(H * 0.38)
/** The line between the sky and the sea. */
export const horizon = (H) => Math.round(H * 0.24)

// ---- the cliffs -------------------------------------------------------------
// Headland behind headland, each reaching further out and paler with distance.
// `tip`: how far across the screen it reaches; `high`, `low`: its top at the
// left and at the tip, as parts of the way from the horizon up to the top of the sky.
const HEADLANDS = [
  { tip: 0.82, high: 0.2, low: 0.1, foot: 0.1, rock: ['#a6b6da', '#9aabd2', '#8d9ec8'], seam: '#8fa0ca', grass: ['#a8d8a8', '#90c898'] },
  { tip: 0.68, high: 0.34, low: 0.22, foot: 0.28, rock: ['#aaa8b4', '#9a98a6', '#878596'], seam: '#8b899a', grass: ['#94d86c', '#74c45c'] },
  { tip: 0.5, high: 0.48, low: 0.33, foot: 0.54, rock: ['#a89d92', '#968a80', '#7d726c'], seam: '#83776f', grass: ['#9cec60', '#62c83c'] },
  { tip: 0.29, high: 0.74, low: 0.58, foot: 1.2, rock: ['#a0927f', '#8b7d6e', '#6d6058'], seam: '#75685c', grass: ['#a0f064', '#5ccc34'] },
]

/** { canvas, surf: [{ x, y, w }], tower: { x, y } }: the cliffs, where the waves break, and where a tower can stand. */
function cliffs(W, H) {
  const sea = horizon(H)
  const top = fieldTop(H)
  const c = canvas(W, top + 6)
  const g = c.getContext('2d')
  const surf = []
  let tower = null
  HEADLANDS.forEach((land, k) => {
    const tip = Math.round(W * land.tip)
    const foot = Math.round(sea + (top - sea) * land.foot)
    const near = (k + 1) / HEADLANDS.length // bigger features the nearer it is
    const crest = (x) => {
      const t = clamp(x / tip, 0, 1)
      const roll = Math.sin(x / (13 + k * 6) + k * 2.1) * (0.8 + k * 0.5)
      return Math.round(sea * (1 - (land.high + (land.low - land.high) * t ** 0.8)) + roll + Math.max(0, t - 0.95) * 50 * near)
    }
    // the face: broad buttresses standing out from it, with a dark cleft beside
    // some of them, narrower at the top than at the foot
    const clefts = []
    for (let x = -6, n = 0; x < tip; n++) {
      x += Math.round((13 + hash(n, k, 51) * 22) * (0.5 + near * 0.6))
      clefts.push({ x, w: (2 + hash(n, k, 55) * 5) * (0.5 + near * 0.6), from: hash(n, k, 56) * 0.45 })
    }
    const layer = draw(W, c.height, (x, y) => {
      const y0 = crest(x)
      if (y < y0 || y > foot) return null
      const down = y - y0
      const t = down / Math.max(1, foot - y0)
      // the point steps outward as it comes down
      const reach = tip - Math.round(4 + k) + Math.floor(down / (6 + k * 2)) + (hash(y >> 1, k, 52) < 0.3 ? 1 : 0)
      if (x > reach) return null
      const turf = 2 + Math.round(near * 2) + (hash(x >> 1, k, 53) < 0.35 ? 1 : 0)
      if (down < 1 + (k > 1 ? 1 : 0)) return land.grass[0]
      if (down < turf) return land.grass[1]
      if (x > reach - 2) return land.rock[0] // the edge catches the light
      let tone = 1
      for (const cleft of clefts) {
        const off = x - cleft.x - Math.round(Math.sin(down / 6 + cleft.x) * 0.8)
        const wide = cleft.w * (0.4 + t)
        if (t > cleft.from && off >= 0 && off < wide) return land.rock[2]
        if (off < 0 && off > -wide * 1.6) tone = 0
      }
      if (y > foot - 3) return land.rock[2] // wet at the foot
      // long beds of rock, one on another
      const bed = down + Math.round(x / 34 + Math.sin(x / 23) * 0.8)
      const every = 5 + k * 2
      if (bed % every === 0 && hash((x + bed * 5) >> 4, Math.floor(bed / every), 54 + k) < 0.62) return land.seam
      return land.rock[tone]
    })
    g.drawImage(layer, 0, 0)
    // (from where the next headland stops hiding it)
    if (k < 3) surf.push({ from: Math.round(W * HEADLANDS[k + 1].tip) + 2 + k * 2, to: tip + 3 + k * 2, y: foot })
    if (k === 2) {
      const x = Math.round(tip * 0.86)
      tower = { x, y: crest(x) + 2 }
      // a stack of rock left standing off the point
      const sx = tip + Math.round(9 + W * 0.012)
      const tall = Math.round((foot - crest(tip)) * 0.55)
      g.drawImage(
        draw(9, tall, (i, j) => {
          const lean = j < 3 ? 2 : j < tall * 0.5 ? 1 : 0
          if (i < lean || i > 8 - lean) return null
          return j < 1 ? land.grass[0] : j < 2 ? land.grass[1] : j % 5 === 0 ? land.seam : land.rock[i < 4 ? 0 : i < 6 ? 1 : 2]
        }),
        sx,
        foot - tall + 1,
      )
      surf.push({ from: sx - 2, to: sx + 11, y: foot })
    }
  })
  return { canvas: c, surf, tower }
}

const SEA = ['#8cc8f0', '#64b0e8', '#4a9ade', '#3a86d0', '#2f76c0']

/** The sea, to the horizon: solid bands, like the sky's. */
function water(W, H) {
  const y0 = horizon(H)
  const h = fieldTop(H) + 6 - y0
  return draw(W, h, (x, y) => (y === 0 ? '#d8f0ff' : SEA[Math.min(SEA.length - 1, Math.floor((y / h) ** 0.8 * SEA.length))]))
}

const GREENS = ['#74d840', '#66d038', '#5ccc34', '#4cbc2c', '#3eaa26', '#359c22']
const RIM = '#a0f064'

const DIRT = ['#a67c48', '#94693a', '#b58c56'] // trodden earth: most of it, the damp, the dry
const MUD = '#74502c'

/**
 * Trodden ground at (x, y), or null where the grass has held. `w`: how worn it
 * is there (over 0 it shows, and 1 is bare mud). `dark`: the grass's shade.
 */
export function trodden(x, y, w, dark) {
  if (w <= -0.6) return null
  // (in blocks of two, so its edges are as chunky as everything else)
  const bx = x >> 1
  const by = y >> 1
  const rough = w + (blotch(bx, by, 5, 61) - 0.5) * 1.15 + (hash(bx, by, 62) - 0.5) * 0.35
  if (rough > 0.3) {
    // tufts that have hung on, pebbles, and hoofprints
    const tuft = blotch(bx, by, 3, 63)
    if (tuft > 0.72 && rough < 1.05) return hash(x, by, 64) < 0.45 ? RIM : dark
    const chip = hash(x >> 1, y, 65)
    if (chip > 0.987) return '#c4c4c4'
    if (chip > 0.975) return '#8c8c8c'
    const hx = ((x % 11) + 11) % 11
    const hy = y % 9
    if (hash(Math.floor(x / 11), Math.floor(y / 9), 66) < 0.3 && (hx === 3 || hx === 5) && (hy === 3 || hy === 4)) return MUD
    const damp = blotch(bx, by, 7, 67)
    return damp > 0.68 ? (damp > 0.8 && rough > 0.75 ? MUD : DIRT[1]) : damp < 0.27 ? DIRT[2] : DIRT[0]
  }
  if (rough > 0.12) return hash(bx, by, 68) < 0.5 ? '#7f9a34' : dark // thin, yellowed grass along it
  return null
}

/**
 * The field: low swells of grass, one in front of another, and the ways the
 * flock and the shepherd have worn into it. `door`: { x, y } of the house.
 * (Friends mode's green is one too: friends/partyField.js.)
 */
export function field(W, H, fold, door, rocks, top = fieldTop(H)) {
  const deep = H - top
  const swells = [0, 0.2, 0.42, 0.66, 0.86].map((at, i) => (x) => top + at * deep + (i ? Math.sin(x / (34 + i * 13) + i * 2.4) * (2 + i * 1.6) + Math.sin(x / (90 + i * 9) + i) * (2 + i * 1.6) : Math.sin(x / 41) * 1.4))
  const mouth = fold.y + fold.ry
  const middle = (y) => fold.x + Math.sin((y - mouth) / 26) * Math.min(1, Math.max(0, y - mouth) / 30) * W * 0.06 - Math.max(0, y - mouth) * 0.35
  // the footpath from the door round to the gate: a few straight goes, smoothed
  const steps = []
  if (door) {
    const to = { x: middle(mouth + 24), y: mouth + 24 }
    for (let i = 0; i <= 60; i++) {
      const t = i / 60
      const bend = { x: door.x + 6, y: to.y - 4 }
      steps.push({ x: (1 - t) ** 2 * door.x + 2 * t * (1 - t) * bend.x + t * t * to.x, y: (1 - t) ** 2 * door.y + 2 * t * (1 - t) * bend.y + t * t * to.y })
    }
    // (feet go round a boulder, not under it)
    for (const s of steps)
      for (const o of rocks) {
        const dx = s.x - o.x
        const dy = s.y - (o.y - 4)
        const d = Math.hypot(dx, dy) || 1
        if (d < o.r + 13) {
          s.x = o.x + (dx / d) * (o.r + 13)
          s.y = o.y - 4 + (dy / d) * (o.r + 13)
        }
      }
  }
  // how worn the ground is, in blocks of two pixels: over 0 it shows, and 1 is bare mud
  const across = (W + 1) >> 1
  const wear = new Float64Array(across * ((H + 1) >> 1)).fill(-1)
  const track = (x, y) => {
    let w = -1
    if (y > mouth - 12) {
      const down = Math.max(0, y - mouth)
      const half = clamp(fold.gap * 1.25 - down * 0.32, 8, 40) + (down / Math.max(1, H - mouth)) * 7
      const off = (x - middle(y)) / half
      // two ruts with a grassy strip up the middle, all churned together at the gate
      const strip = down > 12 ? Math.max(0, 0.9 - Math.abs(off) * 2.3) * Math.min(1, (down - 12) / 18) : 0
      w = 1 - Math.abs(off) ** 1.6 - strip * 1.25
    }
    return w
  }
  for (let y = Math.max(0, (Math.floor(mouth) - 14) & ~1); y < H; y += 2) for (let x = 0; x < W; x += 2) wear[(y >> 1) * across + (x >> 1)] = track(x, y)
  for (const s of steps) {
    for (let y = Math.max(0, (Math.floor(s.y) - 7) & ~1); y < Math.min(H, s.y + 7); y += 2)
      for (let x = Math.max(0, (Math.floor(s.x) - 10) & ~1); x < Math.min(W, s.x + 10); x += 2) {
        const d = Math.hypot(x - s.x, (y - s.y) * 1.5)
        const at = (y >> 1) * across + (x >> 1)
        if (d < 9) wear[at] = Math.max(wear[at], 0.62 - d / 9)
      }
  }
  const edges = swells.map((swell) => Int16Array.from({ length: W }, (_, x) => Math.round(swell(x))))
  return draw(W, H, (x, y) => {
    if (y < edges[0][x]) return null
    let i = edges.length - 1
    while (i > 0 && y < edges[i][x]) i--
    const edge = edges[i][x]
    const grass = GREENS[i]
    const dark = GREENS[Math.min(GREENS.length - 1, i + 2)]
    const earth = trodden(x, y, wear[(y >> 1) * across + (x >> 1)], dark)
    if (earth) return earth
    if (y === edge) return RIM
    // tufts, in little v shapes
    const cx = Math.floor(x / 9)
    const cy = Math.floor(y / 6)
    if (hash(cx, cy, 63) < 0.13 && y > edge + 3) {
      const tx = x - cx * 9 - 3
      const ty = y - cy * 6 - 2
      if ((ty === 0 && (tx === 0 || tx === 2)) || (ty === 1 && tx === 1)) return dark
    }
    return grass
  }, true)
}

// a picture in the evening's light
function inEvening(src, colour) {
  const c = canvas(src.width, src.height)
  const g = c.getContext('2d')
  g.drawImage(src, 0, 0)
  g.globalCompositeOperation = 'multiply'
  g.fillStyle = colour
  g.fillRect(0, 0, c.width, c.height)
  g.globalCompositeOperation = 'destination-in' // (only where there's something drawn)
  g.drawImage(src, 0, 0)
  return c
}

const coast = (W, H) =>
  kept(`cliffs ${W} ${H} ${landKey()}`, () => {
    const land = cliffs(W, H)
    const by = (pic) => inSeason(pic, { grass: true })
    return { surf: land.surf, tower: land.tower, cliffs: [by(land.canvas), by(inEvening(land.canvas, '#d07a8c'))] }
  })
const seaOf = (W, H) =>
  kept(`sea ${W} ${H}`, () => {
    const sea = water(W, H)
    return [sea, inEvening(sea, '#f08c94')]
  })

/** Everything that stands still behind the sheep: { cliffs (in the season's colours), water: [by day, in the evening], surf, tower, field }. */
export const paintFarm = (W, H, fold, door, rocks = []) => ({ ...coast(W, H), water: seaOf(W, H), field: field(W, H, fold, door, rocks) })

/** The fold's pieces (foldPieces), in the season's colours. */
export const ringFor = (fold) =>
  kept(`ring ${fold.rx} ${fold.ry} ${fold.gap} ${landKey()}`, () => {
    const ring = foldPieces(fold)
    return { ...ring, floor: inSeason(ring.floor, { grass: true }), back: outside(inSeason(ring.back)), front: outside(inSeason(ring.front)) }
  })

/** What of the farm can be painted before you get there, a piece at a time. */
export const farmAhead = (W, H, fold) => [() => coast(W, H), () => seaOf(W, H), () => ringFor(fold)]

// ---- the fold ----------------------------------------------------------------

const WALL = 13 // how high its wall is
// field stones, no two alike: rows of uneven height, each stone lit along its top
const block = (along, up, seed) => {
  const row = Math.floor(up / 4)
  const cell = Math.floor((along + hash(row, seed, 71) * 9) / 7)
  const from = (n) => n * 7 + Math.floor(hash(n, row, seed + 5) * 4) - Math.floor(hash(row, seed, 71) * 9)
  const n = along >= from(cell) ? (along >= from(cell + 1) ? cell + 1 : cell) : cell - 1
  if (up % 4 === 3 || along === from(n)) return MORTAR
  const r = hash(n, row, seed)
  if (r > 0.9) return up % 4 === 2 ? '#5ccc34' : '#3c9a2e' // moss
  if (up % 4 === 2) return r < 0.5 ? '#b2b2b2' : '#a0a0a0'
  return STONE[Math.floor(r * 1.1 * STONE.length)] ?? STONE[0]
}

/** The same wall in a straight line, `w` long. */
export function straightWall(w) {
  const h = WALL + 7
  return outlined(
    draw(w, h, (x, y) => {
      const foot = h - 2
      const stone = Math.floor(x / 5)
      const y0 = foot - WALL - Math.floor(hash(stone, 1, 72) * 3)
      if (y < y0 || y > foot) return null
      const cap = foot - WALL + 3
      if (y < cap) {
        if (x % 5 === 0) return MORTAR
        const r = hash(stone, 3, 72)
        return r > 0.8 ? (y === y0 ? '#5ccc34' : '#3c9a2e') : y === y0 ? '#d0d0d0' : r < 0.4 ? '#b2b2b2' : '#a0a0a0'
      }
      if (y === cap) return MORTAR
      if (foot - y < 1 + Math.floor(hash(x >> 1, 1, 76) * 4)) return hash(x, y, 76) < 0.4 ? '#a0f064' : '#3eaa26'
      return block(x, foot - y, 73)
    }),
  )
}

/** The ring, in two halves so the flock can stand between them, and its floor. Each has 4 pixels round it. */
function foldPieces({ rx, ry, gap }) {
  const w = rx * 2 + 9
  const h = ry * 2 + WALL + 12
  const cx = rx + 4
  const cy = ry + WALL + 6
  // the wall, column by column: where the ring is, at the back or the front
  const ring = (front) =>
    outlined(
      draw(w, h, (x, y) => {
        const dx = x - cx
        if (Math.abs(dx) > rx || (front && Math.abs(dx) < gap)) return null
        const way = Math.acos(clamp(dx / rx, -1, 1))
        const next = Math.acos(clamp((Math.abs(dx) + 1) / rx, -1, 1))
        const foot = Math.round(cy + (front ? 1 : -1) * Math.sin(way) * ry)
        // (near the sides it turns away from you, and takes in more of the ring)
        const reach = Math.max(2, Math.round(Math.abs(Math.sin(Math.acos(clamp(Math.abs(dx) / rx, 0, 1))) - Math.sin(next)) * ry))
        // capstones stood on edge, some higher than others
        const along = Math.floor(way * rx)
        const stone = Math.floor(along / 5)
        const y0 = foot - WALL - (front ? reach : 0) - Math.floor(hash(stone, front ? 1 : 0, 72) * 3)
        const y1 = foot + (front ? 0 : reach)
        if (y < y0 || y > y1) return null
        const cap = foot - WALL - (front ? reach : 0) + 3
        if (y < cap) {
          if (along % 5 === 0) return MORTAR
          const r = hash(stone, front ? 3 : 2, 72)
          return r > 0.8 ? (y === y0 ? '#5ccc34' : '#3c9a2e') : y === y0 ? '#d0d0d0' : r < 0.4 ? '#b2b2b2' : '#a0a0a0'
        }
        if (y === cap) return MORTAR
        // grass grown up against the foot of it
        if (front && y1 - y < 1 + Math.floor(hash(x >> 1, 1, 76) * 4)) return hash(x, y, 76) < 0.4 ? '#a0f064' : '#3eaa26'
        return block(along, y1 - y, front ? 73 : 74)
      }),
    )
  // the floor: earth trodden by hooves, straw forked over it, grass at the edges
  const floor = draw(w, h, (x, y) => {
    const e = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2
    if (e > 1) return null
    const bx = x >> 1
    const by = y >> 1
    const straw = blotch(bx, by * 1.6, 7, 75) + (0.5 - Math.abs(y - cy + ry * 0.25) / ry) * 0.35 - (y > cy + ry * 0.55 ? 0.3 : 0)
    if (e > 0.8 && blotch(bx, by, 3, 78) > 0.56) return hash(x, by, 79) < 0.35 ? '#a0f064' : '#4cbc2c'
    if (straw > 0.56) {
      const r = hash((x + y) >> 2, y, 77)
      return r < 0.2 ? '#c99a3c' : r < 0.42 ? '#f4d878' : '#e4bc58'
    }
    if (straw > 0.46 && hash(x >> 2, y, 80) < 0.4) return '#e4bc58' // loose stalks
    const damp = blotch(bx, by, 6, 81)
    return damp > 0.7 ? DIRT[1] : damp < 0.3 ? DIRT[2] : DIRT[0]
  })
  return { back: ring(false), front: ring(true), floor, cx, cy }
}

/** A wooden rack of hay for the flock, and a stone trough of water. */
export const RACK = outlined(
  draw(30, 20, (x, y) => {
    if (x < 1 || x > 28 || y < 1 || y > 18) return null
    const leg = x < 4 || x > 25
    if (y > 13) return leg ? '#7a5530' : null
    if (y > 11) return y === 12 ? '#a87b4c' : '#8b6239'
    if (y < 4 + Math.round(Math.sin(x / 3) + 1)) return y > 1 && x > 2 && x < 27 ? (hash(x, y, 82) < 0.4 ? '#f4d878' : '#e4bc58') : null
    if (leg) return '#a87b4c'
    if (x % 4 === 0) return '#6a4a2a'
    return hash(x, y >> 1, 83) < 0.35 ? '#c99a3c' : '#e4bc58'
  }),
)
export const TROUGH = outlined(
  draw(22, 11, (x, y) => {
    if (x < 1 || x > 20 || y < 1 || y > 9 || (y > 7 && (x < 3 || x > 18))) return null
    if (y < 5 && x > 2 && x < 19 && y > 1) return y === 2 ? '#3a86d0' : x > 5 && x < 11 && y === 3 ? '#d8f0ff' : '#64b0e8'
    return y < 2 || (y === 5 && x > 2 && x < 19) ? '#b2b2b2' : block(x, 9 - y, 84)
  }),
)

/** A gatepost with a lantern on top: [unlit, lit]. */
export const gateposts = [false, true].map((lit) =>
  outlined(
    draw(11, 27, (x, y) => {
      if (y < 1 || y > 25) return null
      if (y < 8) {
        if (y === 1) return x === 5 ? '#6e6e6e' : null
        if (y === 2 || y === 7) return x > 2 && x < 8 ? '#6e6e6e' : null
        return x > 2 && x < 8 ? (lit ? (x === 5 ? '#fff6d8' : '#ffd23a') : '#8fd0f0') : null
      }
      if (y === 8 || y === 9) return x > 0 && x < 10 ? '#c4c4c4' : null
      return x > 1 && x < 9 ? block(x + 3, 25 - y, 77) : null
    }),
  ),
)

const FLAGS = {
  spring: ['#f7a8c4', '#ffd23a', '#8fd0f0', '#fff6d8', '#c89ae0', '#7fe05a'],
  summer: ['#e84a2e', '#ffd23a', '#3f7fd0', '#fff6d8', '#a05ac0', '#4cbc2c'],
  autumn: ['#e8781e', '#ffc048', '#a8421a', '#fff6d8', '#8a4a8a', '#a8a840'],
  winter: ['#e84a2e', '#fff6d8', '#2f8a3a', '#ffd23a', '#e84a2e', '#8fd0f0'],
}
/** Bunting from (0, 0) to (w, 0), sagging `sag` in the middle, blown towards `dir`. */
export function bunting(ctx, x0, y0, x1, y1, sag, time, dir = 1) {
  const w = x1 - x0
  const { season, wind } = climateNow()
  const flags = FLAGS[season]
  for (let x = 0; x <= w; x++) {
    const t = x / w
    const y = Math.round(y0 + (y1 - y0) * t + sag * 4 * t * (1 - t))
    ctx.fillStyle = '#4a2c1a'
    ctx.fillRect(x0 + x, y, 1, 1)
    if (x % 9 !== 2 || x > w - 6) continue
    ctx.fillStyle = flags[Math.floor(x / 9) % flags.length]
    // (each a moment after the last, as a gust goes by)
    const blow = Math.round(wind * 2.4 + Math.sin(time / (13 - wind * 7) - (x * dir) / 11) * (0.6 + wind)) * dir
    ctx.fillRect(x0 + x, y + 1, 6, 2)
    ctx.fillRect(x0 + x + 1 + Math.trunc(blow / 2), y + 3, 4, 1)
    ctx.fillRect(x0 + x + 2 + blow, y + 4, 2, 1)
  }
}

/** A mossy boulder, `r` across from its middle to its side. */
export const boulder = (r, seed) =>
  outlined(
    draw(r * 2 + 7, Math.round(r * 1.35) + 5, (x, y) => {
      const h = Math.round(r * 1.35)
      const dx = (x - r - 3) / r
      const up = (h + 2 - y) / h // 0 at the grass .. 1 at the top
      if (up < 0 || up > 1) return null
      // a lumpy hump, a little to one side, tucked in at the foot
      const lean = (seed % 2 ? 1 : -1) * 0.16
      const half = Math.sqrt(Math.max(0, 1 - Math.max(0, up - 0.18) ** 2 / 0.68)) - (up < 0.1 ? 0.08 : 0)
      const off = dx - lean * up
      if (Math.abs(off) > half + 0.05 * Math.sin(up * 9 + seed)) return null
      const moss = up > 0.72 + 0.09 * Math.sin(dx * 6 + seed * 2)
      if (moss) return up > 0.88 ? '#3c9a2e' : '#2a7a22'
      // three flat faces: lit from the left, like your castles
      if (off < -0.3 + (up - 0.5) * 0.5) return '#a8a8a8'
      if (off > 0.38 - (up - 0.4) * 0.5) return '#5e5e5e'
      return Math.abs(off - 0.1 + up * 0.3) < 0.05 && up < 0.5 ? '#5e5e5e' : '#808080'
    }),
  )

export const HAY = outlined(
  draw(24, 18, (x, y) => {
    const d = Math.hypot((x - 8) / 7, (y - 9) / 7.4)
    if (d < 1) return Math.floor(d * 4) % 2 ? '#c99a3c' : '#f4d878'
    if (x >= 8 && x < 22 && y > 1 && y < 17) return y < 4 ? '#ffe89a' : (y + (x >> 3)) % 4 === 0 ? '#c99a3c' : '#e4bc58'
    return null
  }),
)

/** The bars that close the gap once they're all in, `w` wide. */
export const gateFor = (w) =>
  outlined(
    draw(w + 2, 15, (x, y) => {
      if (x < 1 || x > w || y < 1 || y > 13) return null
      const post = x < 4 || x > w - 3 || Math.abs(x - (w + 1) / 2) < 2
      if (post) return y < 3 ? '#a87b4c' : '#7a5530'
      const bar = (y - 2) % 4
      return bar === 0 ? '#a87b4c' : bar === 1 ? '#8b6239' : null
    }),
    '#3b2a1a',
  )

// ---- the crook, held upright: its hook is the pointer
const CROOK_ROWS = ['...kkkkkk....', '..kyttttbk...', '.kyttttttbk..', '.kttkkkkttbk.', '.ktbk..kttbk.', '.ktbk...ktbk.', '..kk....ktbk.', '........ktbk.', '........ktbk.']
const SHAFT = Array.from({ length: 17 }, (_, i) => (i === 5 ? '........kbbk.' : i === 11 ? '........kytk.' : '........ktbk.'))
export const crook = () => sprite([...CROOK_ROWS, ...SHAFT, '.........kk..'], { k: K, t: '#a87b4c', y: '#d9a066', b: '#7a5530' })

let cursor = null
/** The crook as a CSS cursor (twice its size, so each art pixel shows). */
export function crookCursor() {
  if (cursor) return cursor
  const small = crook()
  const c = canvas(small.width * 2, small.height * 2)
  const g = c.getContext('2d')
  g.imageSmoothingEnabled = false
  g.drawImage(small, 0, 0, c.width, c.height)
  return (cursor = `url(${c.toDataURL()}) 6 4, pointer`)
}
