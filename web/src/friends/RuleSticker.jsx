// The rule of a round as a pixel sticker: two players' sheep facing each other.
//
//   herd    one thought bubble over both of them (think the same thing!), with
//           a little trail of bubbles down to each sheep
//   stray   the two sheep walk up and headbutt; when they back off, a dotted
//           line between them and a red X in the middle show up (don't!)
//
// The bubble, trail, line and X are drawn on a pixel grid (ART_W x ART_H) as
// SVG squares, so they scale up crisp like the rest of the game's art.
import Puff from './Puff'
import './RuleSticker.css'

const ART_W = 56
const ART_H = 34
const INK = '#2a1d3a'
const CREAM = '#fff6d8'
const SHADE = '#e8d9a8'

// the thought bubble: overlapping circles of cream with a dark outline
const BUBBLE = { x: 15, y: 0, w: 26, h: 13, blobs: [[7, 7, 4.6], [13, 5.6, 5.4], [19, 7, 4.6], [10, 8.6, 3.6], [16, 8.6, 3.6]] }
// the shared idea inside it: a little lightbulb
const BULB = [
  '.###.',
  '#yyy#',
  '#ywy#',
  '#yyy#',
  '.#o#.',
  '.ooo.',
]
const BULB_COLORS = { '#': INK, y: '#ffd23a', w: '#fffbe8', o: '#b98867' }
// the trail of bubbles from the big one down to each sheep's head: [x, y, size]
const TRAILS = [
  [17, 15, 3],
  [14, 19, 2],
  [36, 15, 3],
  [40, 19, 2],
]

function bubblePixels() {
  const { x: ox, y: oy, w, h, blobs } = BUBBLE
  const inside = (x, y) => blobs.some(([bx, by, r]) => (x + 0.5 - bx) ** 2 + (y + 0.5 - by) ** 2 <= r * r)
  const px = []
  for (let y = -1; y <= h; y++) {
    for (let x = -1; x <= w; x++) {
      if (inside(x, y)) px.push([ox + x, oy + y, inside(x + 1, y + 1) ? CREAM : SHADE])
      else if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => inside(x + dx, y + dy))) px.push([ox + x, oy + y, INK])
    }
  }
  const bx = ox + Math.floor((w - BULB[0].length) / 2)
  const by = oy + Math.floor((h - BULB.length) / 2) + 1
  BULB.forEach((row, y) => [...row].forEach((c, x) => BULB_COLORS[c] && px.push([bx + x, by + y, BULB_COLORS[c]])))
  for (const [tx, ty, s] of TRAILS) {
    for (let y = -1; y <= s; y++) {
      for (let x = -1; x <= s; x++) {
        const edge = x < 0 || y < 0 || x === s || y === s
        const corner = (x < 0 || x === s) && (y < 0 || y === s)
        if (!corner) px.push([tx + x, ty + y, edge ? INK : CREAM])
      }
    }
  }
  return px
}

// the dotted line, and the red X over its middle
function apartPixels() {
  const px = []
  const y = 27
  for (let x = 14; x <= 40; x += 4) {
    px.push([x, y - 1, INK], [x + 1, y - 1, INK], [x, y, CREAM], [x + 1, y, CREAM], [x, y + 1, INK], [x + 1, y + 1, INK])
  }
  // the X: 7x7 of red with a dark outline
  const cx = 27
  const red = new Set()
  for (let i = -3; i <= 3; i++) {
    for (const [dx, dy] of [[i, i], [i, -i], [i + 1, i], [i + 1, -i]]) red.add(`${cx + dx},${y + dy}`)
  }
  const isRed = (x, y) => red.has(`${x},${y}`)
  for (let yy = y - 5; yy <= y + 5; yy++) {
    for (let xx = cx - 5; xx <= cx + 6; xx++) {
      if (isRed(xx, yy)) px.push([xx, yy, (xx + yy) % 3 === 0 ? '#ff6a4a' : '#e84a2e'])
      else if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => isRed(xx + dx, yy + dy))) px.push([xx, yy, INK])
    }
  }
  return px
}

// the bonk when the two heads meet: a little yellow star
function sparkPixels() {
  const cx = 27
  const cy = 19
  const px = []
  const star = ['..#..', '.#y#.', '#yWy#', '.#y#.', '..#..']
  const C = { '#': INK, y: '#ffd23a', W: '#fffbe8' }
  star.forEach((row, y) => [...row].forEach((c, x) => C[c] && px.push([cx - 2 + x, cy - 2 + y, C[c]])))
  for (const [x, y] of [[cx - 5, cy - 3], [cx + 5, cy - 3], [cx, cy - 5]]) px.push([x, y, '#ffd23a'])
  return px
}

const ART = { herd: bubblePixels(), stray: apartPixels() }
const SPARK = sparkPixels()

function Pixels({ px, className }) {
  return (
    <svg className={className} viewBox={`0 0 ${ART_W} ${ART_H}`} shapeRendering="crispEdges" aria-hidden="true">
      {px.map(([x, y, fill], i) => (
        <rect key={i} x={x} y={y} width="1" height="1" fill={fill} />
      ))}
    </svg>
  )
}

/**
 * `label`: herd or stray. `colors`: the two sheep's colours (yours first).
 * `small`: the tooltip's size.
 */
export default function RuleSticker({ label, colors = ['white', 'cream'], small = false }) {
  const [a, b] = colors
  // (a sticker, in the game's pixel style: white paper with stepped pixel
  // corners and a dark edge, a hard shadow, its corner peeling up in steps, and
  // what it means written on it)
  return (
    <span className={`rule-card rule-card--${label}${small ? ' rule-card--small' : ''}`}>
      <span className="rule-card__paper">
      <span className={`rule-sticker rule-sticker--${label}${small ? ' rule-sticker--small' : ''}`} role="img" aria-label={label === 'herd' ? 'Two sheep thinking the same thing' : 'Two sheep that must not think the same thing'}>
        <Puff color={a} className="rule-sticker__sheep rule-sticker__sheep--left" facing={1} />
        <Puff color={b ?? 'cream'} className="rule-sticker__sheep rule-sticker__sheep--right" facing={-1} />
        <Pixels px={ART[label]} className="rule-sticker__art" />
        {label === 'stray' && <Pixels px={SPARK} className="rule-sticker__spark" />}
      </span>
      <span className="rule-card__caption" aria-hidden="true">{label === 'herd' ? 'Think alike!' : "Don't match!"}</span>
      <span className="rule-card__peel" aria-hidden="true" />
      </span>
    </span>
  )
}
