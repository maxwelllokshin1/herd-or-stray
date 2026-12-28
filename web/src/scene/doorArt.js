// The barn doors' timber and iron (BarnDoors.jsx slides them).
import { draw, hash, outlined } from './pixels'
import { kept } from './warm'

const WOOD = ['#a87b4c', '#9a6f42', '#b58755']
export const BEAM = ['#d9a066', '#c08a50', '#7a5530']
const IRON = ['#4a4a4a', '#6e6e6e']
const EDGE = 5 // the frame round a door

/** The left-hand door, `w` x `h`: upright planks in a frame, with a brace across each half. */
const paintLeaf = (w, h) => {
  const plank = 11
  const mid = Math.round(h * 0.5)
  const c = draw(w, h, (x, y) => {
    const fromEdge = Math.min(x, w - 1 - x)
    // the frame, and the rail across the middle
    const rail = Math.min(y, h - 1 - y, Math.max(0, Math.abs(y - mid) - EDGE))
    if (fromEdge < EDGE || rail < EDGE) {
      const at = fromEdge < EDGE && !(rail < EDGE && fromEdge > 1) ? fromEdge : rail
      if (at === EDGE - 1 || fromEdge === 0) return '#000000'
      return at === 1 ? BEAM[0] : BEAM[1]
    }
    // the braces: corner to corner, up to the hinges
    const top = y < mid
    const y0 = top ? EDGE : mid + EDGE
    const tall = top ? mid - EDGE * 2 : h - mid - EDGE * 2
    const t = (y - y0) / Math.max(1, tall)
    const line = EDGE + (top ? 1 - t : t) * (w - EDGE * 2)
    const steep = Math.max(1, (w - EDGE * 2) / Math.max(1, tall))
    const off = Math.abs(x - line) / Math.hypot(1, steep)
    if (off < 4) return BEAM[x < line ? 0 : 1]
    if (off < 5) return '#000000'
    // the planks: a gap, a lit side, and the odd line of grain and nail
    const n = Math.floor(x / plank)
    const i = x % plank
    if (i === 0) return BEAM[2]
    if (i === 1) return '#c08a50'
    if (hash(x, y >> 4, 141) < 0.07) return '#8a6238'
    if (hash(n, y >> 5, 142) < 0.12 && i === 5 && y % 32 === 9) return IRON[0]
    return WOOD[Math.floor(hash(n, 7, 143) * WOOD.length)]
  })
  // iron straps, and the ring you pull it by
  const g = c.getContext('2d')
  for (const y of [Math.round(h * 0.16), Math.round(h * 0.84)]) {
    const long = Math.round(w * 0.45)
    g.fillStyle = '#000000'
    g.fillRect(0, y - 4, long + 1, 9)
    g.fillStyle = IRON[0]
    g.fillRect(0, y - 3, long, 7)
    g.fillStyle = IRON[1]
    g.fillRect(0, y - 3, long, 1)
    for (let x = 6; x < long; x += 14) g.fillRect(x, y, 2, 2)
  }
  const ring = outlined(draw(15, 17, (x, y) => {
    if (y < 1 || y > 15 || x < 1 || x > 13) return null
    if (y < 5) return Math.abs(x - 7) < 3 ? IRON[1] : null
    const d = Math.hypot(x - 7, y - 9.5)
    return d < 5.6 && d > 3.4 ? (y < 9 ? '#9a9a9a' : IRON[1]) : null
  }))
  g.drawImage(ring, w - EDGE - 19, mid - 26)
  return c
}

export const leaf = (w, h) => kept(`door ${w} ${h}`, () => paintLeaf(w, h))
