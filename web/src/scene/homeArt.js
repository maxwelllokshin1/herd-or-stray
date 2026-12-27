// The shepherd's home: whitewash over field stone, a deep thatch roped down
// against the sea wind, a half door with someone looking out over it, the crook
// leaning ready, and a lean-to for the hay and the fleeces. Round it, what he
// works with. Black outlines and flat colours, like the sheep and the castles.
import { climateNow } from './climate'
import { blotch, draw, hash, outlined } from './pixels'

const WOOD = ['#a87b4c', '#8b6239', '#5f4226']
const STRAW = ['#f0c868', '#dca848', '#c08c34', '#94682a']
const STONE = ['#a0a0a0', '#8c8c8c', '#787878']
const GAP = '#5a5a5a'

const stone = (x, y, seed) => {
  const row = Math.floor(y / 4)
  const at = x + Math.floor(hash(row, 0, seed) * 6)
  if (y % 4 === 3 || at % 6 === 0) return GAP
  return y % 4 === 0 ? '#b8b8b8' : STONE[Math.floor(hash(Math.floor(at / 6), row, seed) * 3)]
}

// a sheep's face, looking out over the half door
const FACE = ['..wwww..', '.wwwwww.', 'wwwwwwww', 'kkwkkwkk', 'wwkkkkww', 'wwykkyww', 'wwkkkkww', '.wwkpww.']
const FACE_INK = { w: '#e8e8e8', k: '#1c1c1c', y: '#ffd890', p: '#e08ad0' }

const W = 80
const H = 50
const FLOOR = H - 2 // the row the walls stand on
const WALL = { x0: 5, x1: 54, y0: 25 }
const DOOR = { x0: 24, x1: 33, y0: 30 }
const SHED = { x0: 55, x1: 76, y0: 33 }

/** `lit`: evening, with the fire showing in the windows. `kept`: false is how it is before you've earned it: patched, dark, and no flowers. */
function house(lit, kept) {
  const roofLeft = (y) => 1 + Math.round(9 * (1 - (y - 9) / 19) ** 1.5)
  const pane = lit && kept ? ['#fff0a0', '#ffc040'] : kept ? ['#a8dcf4', '#64b0e8'] : ['#4a5a68', '#3c4a56']
  const c = outlined(
    draw(W, H, (x, y) => {
      if (x < 1 || y < 1 || x > W - 2 || y > FLOOR) return null
      // the chimney, with its pot
      if (x >= 41 && x <= 48 && y >= 3 && y < 12) return y < 5 ? '#b8b8b8' : stone(x, y, 5)
      if (x >= 43 && x <= 46 && y < 3) return '#b0563a'
      // the thatch: layer over layer, each with a ragged edge
      if (y >= 9 && y < 29) {
        const left = roofLeft(y)
        const right = 58 - left
        const eave = 27 + (hash(x >> 1, 0, 11) < 0.5 ? 1 : 0)
        if (x >= left && x <= right && y <= eave) {
          if (y < 13) {
            // the ridge, pinned down with a criss-cross of hazel
            if (y === 9) return STRAW[0]
            return (x + y) % 6 === 0 || (x - y + 60) % 6 === 0 ? STRAW[3] : STRAW[1]
          }
          if (!kept && blotch(x, y, 6, 12) > 0.74) return hash(x, y, 13) < 0.3 ? '#5a3c1c' : '#70502a' // worn through
          if (blotch(x, y * 1.4, 7, 14) > (kept ? 0.83 : 0.7)) return hash(x, y, 15) < 0.4 ? '#7cc048' : '#4c9a3c' // moss
          // two ropes, with stones on the ends
          if ((y === 18 || y === 23) && x % 2) return '#6a4a24'
          const layer = (y - 13 + (hash(x >> 1, 1, 16) < 0.5 ? 1 : 0)) % 5
          if (layer === 4) return STRAW[3]
          return hash(x, y >> 1, 17) < 0.2 ? STRAW[2] : layer === 0 ? STRAW[0] : STRAW[1]
        }
      }
      if (x >= SHED.x0 && x <= SHED.x1) {
        // the lean-to: a mossy board roof, open at the front
        const slope = 22 + Math.round((x - SHED.x0) * 0.42)
        if (y >= slope && y < slope + 4) return y === slope ? WOOD[0] : (x - SHED.x0) % 5 === 4 ? WOOD[2] : blotch(x, y, 5, 18) > 0.66 ? '#4c9a3c' : WOOD[1]
        if (y < slope + 4) return null
        if (x > SHED.x1 - 3) return x === SHED.x1 - 2 ? WOOD[0] : WOOD[1]
        // hay stacked at the back, and fleeces rolled up in front of it
        if (y >= 43 && x >= 57 && x <= 72) {
          const fx = (x - 57) % 8
          if ((fx === 0 || fx === 7) && (y === 43 || y === FLOOR)) return '#9a7430'
          return fx === 7 ? '#8a8a8a' : y > 46 ? '#a8a8a8' : (fx + y) % 5 === 0 ? '#b4b4b4' : '#e4e4e4'
        }
        const heap = 36 + Math.round(((x - 64) / 7) ** 2 * 2)
        if (y >= heap) return hash(x, y, 19) < 0.25 ? STRAW[2] : hash(x, y, 19) > 0.8 ? '#ffe89a' : STRAW[0]
        return lit && kept ? '#5a3a1c' : '#33241a'
      }
      if (x < WALL.x0 || x > WALL.x1 || y < WALL.y0) return null
      // the half door, in its stone frame
      if (x >= DOOR.x0 - 2 && x <= DOOR.x1 + 2 && y >= DOOR.y0 - 2) {
        if (x < DOOR.x0 || x > DOOR.x1 || y < DOOR.y0) return (x + y) % 4 === 0 ? GAP : '#b8b8b8'
        if (y >= 40) return y === 40 ? '#f0705a' : (x - DOOR.x0) % 4 === 3 ? '#8e2416' : '#c8381e'
        return lit && kept ? '#ffb040' : kept ? '#7a5636' : '#2a1c14'
      }
      // the windows: four panes in green frames, on stone sills
      for (const wx of [8, 43]) {
        if (x < wx - 1 || x > wx + 9 || y < 31 || y > 40) continue
        if (y === 40) return '#b8b8b8'
        if (x < wx || x > wx + 8 || y === 31 || y === 39) return '#2f7a3a'
        if (x === wx + 4 || y === 35) return '#2f7a3a'
        if (!kept && wx === 43) return (x + y) % 5 < 2 ? WOOD[0] : WOOD[1] // boarded up
        return x + y < wx + 37 ? pane[0] : pane[1]
      }
      // whitewash, worn back to the stone at the corners and the foot
      const bare = y > 44 || x < 8 || x > 52 ? 0.45 : 0
      if (blotch(x, y, 5, 20) + bare > (kept ? 0.86 : 0.7)) return stone(x, y, 21)
      return y < 31 ? '#d0c4a8' : hash(x >> 2, y >> 1, 22) < 0.12 ? '#e4dac0' : '#f6eeda'
    }),
  )
  const g = c.getContext('2d')
  const box = (colour, x, y, w, h) => {
    g.fillStyle = colour
    g.fillRect(x, y, w, h)
  }
  // stones hanging off the ropes at the eaves
  for (const x of [8, 20, 37, 49]) {
    box('#000000', x - 1, 28, 4, 4)
    box('#a0a0a0', x, 28, 2, 3)
  }
  if (!kept) return c
  FACE.forEach((row, j) => [...row].forEach((k, i) => FACE_INK[k] && box(FACE_INK[k], DOOR.x0 + 1 + i, DOOR.y0 + 2 + j, 1, 1)))
  // flowers along the sills
  for (const wx of [8, 43]) {
    box('#5f4226', wx - 1, 40, 11, 3)
    for (let i = 0; i < 5; i++) {
      box('#4cbc2c', wx + i * 2, 38, 1, 2)
      box(['#e84a2e', '#ffd23a', '#fff6d8', '#a05ac0', '#e84a2e'][i], wx + i * 2, 37, 1, 2)
    }
  }
  // the lantern by the door, and the crook leaning ready
  box('#000000', 18, 29, 5, 7)
  box(lit ? '#ffd23a' : '#8fd0f0', 19, 31, 3, 4)
  box('#8c8c8c', 19, 30, 3, 1)
  const crook = [[38, 25], [37, 24], [36, 25], [36, 26], [39, 26]]
  for (const [x, y] of crook) box('#000000', x - 1, y - 1 + 5, 3, 3)
  for (let y = 27; y < 44; y++) box('#000000', 38, y + 5 > FLOOR ? FLOOR : y + 5, 3, 1)
  for (const [x, y] of crook) box('#d9a066', x, y + 5, 1, 1)
  for (let y = 27; y < 43; y++) box('#d9a066', 39, y + 5, 1, 1)
  return c
}

/** Shep's own house. */
const kennel = () =>
  outlined(
    draw(25, 21, (x, y) => {
      if (y < 1 || y > 19 || x < 1 || x > 23) return null
      const half = 2 + y * 1.25
      const off = Math.abs(x - 12)
      if (y < 9 && off <= half) return off > half - 3 ? (y % 3 === 2 ? '#8e2416' : '#c8381e') : off < 2 && y > 5 && y < 8 ? '#fff6d8' : WOOD[0]
      if (y < 9 || off > 9) return null
      const arch = off < 5 && (y > 11 || (y > 9 && off < 4))
      if (arch) return y > 17 ? STRAW[0] : '#2a1c14'
      return (x + 1) % 5 === 0 ? WOOD[2] : y === 9 ? WOOD[2] : WOOD[0]
    }),
  )

/** Turf cut and stacked to dry, for the fire. */
const turf = () =>
  outlined(
    draw(24, 15, (x, y) => {
      const half = 3 + y * 0.72
      if (y < 1 || y > 13 || Math.abs(x - 11.5) > half) return null
      const row = Math.floor((y - 1) / 3)
      if ((y - 1) % 3 === 2 || (x + (row % 2) * 3) % 6 === 0) return '#2e1c10'
      return (y - 1) % 3 === 0 ? '#7a5230' : hash((x + (row % 2) * 3) / 6, row, 24) < 0.5 ? '#5a3a20' : '#66432a'
    }),
  )

// on the line: fleeces, and jumpers knitted from them once it's cold
const WASHING = {
  spring: [['#e4e4e4', '#b0b0b0'], ['#f7a8c4', '#cc7a98'], ['#f3dfae', '#cbb684']],
  summer: [['#e4e4e4', '#b0b0b0'], ['#f3dfae', '#cbb684'], ['#8a8894', '#66646f']],
  autumn: [['#e8a050', '#b8702a'], ['#f3dfae', '#cbb684'], ['#a05a3a', '#783c22']],
  winter: [['#e85a42', '#b03420'], ['#fff6d8', '#d0c4a0'], ['#4a9a5a', '#2f7040']],
}
/** The washing on its line between two posts, in each season, blown out by 0 to 3 pixels. */
const fleeces = (season) =>
  [0, 1, 2, 3].map((blow) =>
    outlined(
      draw(46, 24, (x, y) => {
        if (y < 1 || y > 22 || x < 1 || x > 44) return null
        if (x < 3 || x > 42) return x === 1 || x === 43 ? WOOD[0] : WOOD[1]
        const sag = 3 + Math.round(Math.sin((x / 45) * Math.PI) * 2)
        const n = Math.floor((x - 5) / 12)
        const i = (x - 5) % 12
        const shift = Math.round((blow * Math.max(0, y - sag)) / 11)
        if (n >= 0 && n < 3 && i >= 1 + shift && i < 9 + shift && y >= sag && y < 16 + (i % 3 === 0 ? 1 : 0)) {
          const [light, shade] = WASHING[season][n]
          return y === sag ? '#e84a2e' : (i * 3 + y * 2) % 7 < 2 || y > 13 ? shade : light
        }
        return y === sag ? '#5f4226' : null
      }),
    ),
  )

/** A milk churn. */
const churn = () => outlined(draw(10, 15, (x, y) => {
  if (y < 1 || y > 13) return null
  const off = Math.abs(x - 4.5)
  if (off > (y < 3 ? 2.5 : y < 5 ? 1.8 : 3.6)) return null
  return y === 7 || y === 11 ? '#6e7a86' : x < 4 ? '#dfe8ee' : x < 6 ? '#b8c4ce' : '#8e9aa6'
}))

let made = null
/** { house: { day, evening, old }, door: { x }, smoke: { x }, kennel, turf, churn }, painted once. */
export function homeArt() {
  made ??= {
    house: { day: house(false, true), evening: house(true, true), old: house(false, false) },
    door: { x: 29 }, // the middle of its door, from its left
    smoke: { x: 44 },
    kennel: kennel(),
    turf: turf(),
    churn: churn(),
  }
  return made
}

const lines = {}
/** The washing line now. */
export function washing(time) {
  const { season, wind } = climateNow()
  lines[season] ??= fleeces(season)
  return lines[season][Math.max(0, Math.min(3, Math.round(wind * 2.2 + Math.sin(time / (22 - wind * 13)) * (0.7 + wind * 0.6))))]
}

/** Turf smoke going up from a chimney at (x, y), and away on the wind (towards `dir`). */
export function smoke(ctx, x, y, time, dir = 1) {
  const { wind } = climateNow()
  for (let i = 0; i < 5; i++) {
    const t = ((time + i * 40) % 200) / 200
    ctx.globalAlpha = 0.75 * (1 - t)
    ctx.fillStyle = '#f0ecf6'
    const size = 2 + Math.floor(t * 4)
    ctx.fillRect(Math.round(x + Math.sin((time + i * 60) / 30) * 2 + t * (5 + wind * 34) * dir), Math.round(y - 2 - t * (24 - wind * 12)), size, size)
  }
  ctx.globalAlpha = 1
}
