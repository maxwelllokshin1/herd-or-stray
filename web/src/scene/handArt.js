// The hand that slaps a card over to its other side (daily/Cards.jsx), and
// the impact frame as it lands: a shepherd's hand in a tweed sleeve with a woolly
// cuff, in the same flat colours and solid black line as the dog and the sheep.
import { canvas, outlined, px } from './pixels'

const C = {
  s: '#f0b48a', // skin
  l: '#ffd2ac', // its light
  d: '#c47f58', // its shade
  w: '#ececec', // the cuff's wool
  W: '#a8a8a6',
  g: '#3f7d4a', // the sleeve
  G: '#2c5a38',
  h: '#79a85c', // its checks
}

/** Fills rounded bars ([x0, y0, x1, y1, thickness]) of a colour. */
function bars(g, colour, list) {
  g.fillStyle = colour
  for (const [x0, y0, x1, y1, r] of list) {
    const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2) || 1
    for (let i = 0; i <= n; i++) {
      const cx = x0 + ((x1 - x0) * i) / n
      const cy = y0 + ((y1 - y0) * i) / n
      for (let y = Math.floor(cy - r); y <= cy + r; y++)
        for (let x = Math.floor(cx - r); x <= cx + r; x++) if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= r * r) g.fillRect(x, y, 1, 1)
    }
  }
}

const W = 340 // (the arm is long enough to reach in from the side of a wide screen)
const H = 42

/** The open hand, fingers to the left, its sleeve off to the right. */
function drawHand() {
  const c = canvas(W, H)
  const g = c.getContext('2d')
  // a part, with its own black line round it, over what's there already
  const part = (paint) => {
    const p = canvas(W, H)
    paint(p.getContext('2d'))
    g.drawImage(outlined(p), 0, 0)
  }
  // the sleeve, checked
  part((q) => {
    for (let y = 11; y < 33; y++) for (let x = 43; x < W; x++) {
      q.fillStyle = y > 28 ? C.G : (x + 2) % 6 === 0 || y % 6 === 0 ? C.h : C.g
      q.fillRect(x, y, 1, 1)
    }
  })
  // four fingers, spread, the furthest one first
  for (const f of [
    [24, 14, 11, 5, 2.7],
    [23, 18, 6, 12, 2.8],
    [23, 23, 5, 21, 2.8],
    [24, 27, 8, 30, 2.6],
  ])
    part((q) => {
      bars(q, C.s, [f])
      const [x0, y0, x1, y1, r] = f
      bars(q, C.l, [[x0 - 4, y0 - 1.4, x1, y1 - 1.4, r - 1.8]])
    })
  // the palm over their roots, then the thumb
  part((q) => {
    bars(q, C.s, [[28, 17, 38, 18, 6.4], [28, 25, 38, 25, 6.4]])
    bars(q, C.d, [[30, 29.5, 40, 29.5, 1.5]])
    bars(q, C.l, [[27, 14, 35, 14, 1.6]])
  })
  // (no line where the fingers join on)
  bars(g, C.s, [[23.5, 15.5, 26, 26, 1.9]])
  bars(g, C.d, [[28, 20, 34, 23, 0.8], [27, 25, 33, 26, 0.8]])
  part((q) => {
    bars(q, C.s, [[34, 30, 24, 37, 2.9]])
    bars(q, C.l, [[31, 31, 25, 35.5, 1.1]])
  })
  bars(g, C.s, [[33.5, 27.5, 35, 29.5, 2.2]])
  // the woolly cuff
  part((q) => {
    bars(q, C.w, [[42, 11, 42, 11, 3.8], [43, 17, 43, 17, 3.8], [42, 23, 42, 23, 3.8], [43, 29, 43, 29, 3.8], [42.5, 32, 42.5, 32, 3]])
    bars(q, C.W, [[44, 31, 44, 33, 1.6], [45, 13, 45, 13, 1], [45, 20, 45, 20, 1], [44, 26, 44, 26, 1]])
  })
  return c
}

/** A jagged burst: `spikes` points, in black, orange, yellow and white. */
function drawBurst(size, spikes, turn) {
  const c = canvas(size, size)
  const g = c.getContext('2d')
  const img = g.createImageData(size, size)
  const out = new Uint32Array(img.data.buffer)
  const rings = [
    [1, px('#2a1d3a')],
    [0.9, px('#e84a2e')],
    [0.78, px('#ffd23a')],
    [0.52, px('#ffffff')],
  ]
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const dx = x + 0.5 - size / 2
      const dy = y + 0.5 - size / 2
      const a = ((Math.atan2(dy, dx) / (Math.PI * 2) + 1 + turn) * spikes) % 1
      const long = 0.72 + 0.28 * ((Math.floor((Math.atan2(dy, dx) / (Math.PI * 2) + 1 + turn) * spikes) * 7) % 3) / 2
      const reach = (size / 2) * (0.5 + (long - 0.5) * Math.abs(2 * a - 1))
      const d = Math.hypot(dx, dy) / reach
      for (const [r, colour] of rings) if (d <= r) out[y * size + x] = colour
    }
  g.putImageData(img, 0, 0)
  return c
}

/** Speed lines, from the edges of the screen toward the middle. */
function drawLines() {
  const [w, h] = [192, 120]
  const c = canvas(w, h)
  const g = c.getContext('2d')
  g.fillStyle = '#fff6d8'
  g.fillRect(0, 0, w, h)
  const img = g.getImageData(0, 0, w, h)
  const out = new Uint32Array(img.data.buffer)
  const ink = px('#2a1d3a')
  const n = 84
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const dx = (x + 0.5 - w / 2) / (w / 2)
      const dy = (y + 0.5 - h / 2) / (h / 2)
      const a = (Math.atan2(dy, dx) / (Math.PI * 2) + 1) * n
      const i = Math.floor(a) % n
      const starts = 0.5 + ((i * 37) % 11) / 22 // how far in it reaches
      const d = Math.hypot(dx, dy)
      if ((i * 13) % 5 < 3 && d > starts && Math.abs((a % 1) - 0.5) < (d - starts) * 0.7) out[y * w + x] = ink
    }
  g.putImageData(img, 0, 0)
  return c
}

let made = null
/** Pictures as addresses: { hand, burst: [2 frames], lines }. */
export function handArt() {
  if (made) return made
  made = {
    hand: drawHand().toDataURL(),
    burst: [drawBurst(72, 11, 0).toDataURL(), drawBurst(72, 11, 0.045).toDataURL()],
    lines: drawLines().toDataURL(),
  }
  return made
}
