// The wolf hiding inside your sheep costume. 32x32 with feet on row 25 like
// sheep.png, so it can swap in where the sheep stands. `fat` (0-4) rounds out
// its belly as it eats.
import { canvas, flipped, px } from './pixels'

const SIZE = 32
const OUTLINE = px('#1e1b26')

function toCanvas(cells) {
  const c = canvas(SIZE, SIZE)
  const g = c.getContext('2d')
  const img = g.createImageData(SIZE, SIZE)
  new Uint32Array(img.data.buffer).set(cells)
  g.putImageData(img, 0, 0)
  return c
}

// Draws a dark outline around everything filled, like the hand-drawn sprites.
function outline(cells) {
  const out = cells.slice()
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      if (cells[y * SIZE + x]) continue
      const near = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ].some(([dx, dy]) => {
        const nx = x + dx
        const ny = y + dy
        return nx >= 0 && ny >= 0 && nx < SIZE && ny < SIZE && cells[ny * SIZE + nx] && cells[ny * SIZE + nx] !== OUTLINE
      })
      if (near) out[y * SIZE + x] = OUTLINE
    }
  }
  return out
}

// ---- wolf ------------------------------------------------------------------
export const WOLF_FUR = { grey: '#8a90a0', dark: '#5d6272', light: '#c4c9d4', eye: '#ffd23a' }
export const MAX_FAT = 4

const W_GREY = px(WOLF_FUR.grey)
const W_DARK = px(WOLF_FUR.dark)
const W_LIGHT = px(WOLF_FUR.light)
const W_EYE = px(WOLF_FUR.eye)
const W_NOSE = px('#1e1b26')

function wolfFrame({ legs = 0, howl = false, fat = 0 }) {
  const cells = new Uint32Array(SIZE * SIZE)
  const fill = (x0, y0, w, h, colour) => {
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) if (x >= 0 && y >= 0 && x < SIZE && y < SIZE) cells[y * SIZE + x] = colour
  }
  const ellipse = (cx, cy, rx, ry, colour) => {
    for (let y = Math.floor(cy - ry); y <= cy + ry; y++)
      for (let x = Math.floor(cx - rx); x <= cx + rx; x++) if (((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 <= 1) fill(x, y, 1, 1, colour)
  }
  // tail, swept up behind
  ;[
    [4, 13],
    [3, 12],
    [2, 11],
    [2, 10],
    [1, 9],
  ].forEach(([x, y]) => fill(x, y, 2, 2, W_GREY))
  fill(1, 8, 1, 1, W_LIGHT)
  // legs, swapping pairs while running
  const front = legs ? 1 : 0
  const back = legs ? -1 : 0
  for (const [x, shift] of [
    [7, back],
    [10, -back],
    [17, front],
    [20, -front],
  ]) {
    fill(x + shift, 20, 2, 5, W_DARK)
    fill(x + shift, 24, 2, 1, W_GREY)
  }
  // body (drawn over the tops of the legs; a fat wolf's belly hangs low)
  fill(6, 12, 16, 8, W_GREY)
  fill(7, 11, 14, 1, W_GREY)
  if (fat) ellipse(14, 15.5 + fat * 0.5, 8 + fat * 0.9, 4 + fat * 0.6, W_GREY)
  fill(7, 12, 14, 2, W_DARK) // darker back
  if (fat) ellipse(14, 17.5 + fat * 0.6, 5 + fat * 0.8, 1.5 + fat * 0.5, W_LIGHT)
  else fill(8, 18, 12, 2, W_LIGHT) // pale belly
  // head (raised and pointing up while howling)
  const lift = howl ? 3 : 0
  fill(19, 7 - lift, 8, 8, W_GREY)
  fill(19, 13 - lift, 8, 3 + lift, W_GREY) // neck fills the gap
  fill(21, 5 - lift, 2, 2, W_GREY) // ears
  fill(25, 5 - lift, 2, 2, W_GREY)
  fill(21, 4 - lift, 1, 1, W_DARK)
  fill(25, 4 - lift, 1, 1, W_DARK)
  if (howl) {
    fill(26, 3 - lift + 3, 3, 3, W_LIGHT) // snout tipped up
    fill(28, 2 - lift + 3, 2, 2, W_LIGHT)
    fill(29, 2 - lift + 3, 1, 1, W_NOSE)
  } else {
    fill(27, 10, 4, 3, W_LIGHT) // snout
    fill(30, 10, 1, 1, W_NOSE)
  }
  fill(23, 9 - lift, 1, 1, W_EYE)
  return toCanvas(outline(cells))
}

const cache = new Map()
/** { 1: { run, stand, howl }, -1: {...} } for a fatness 0..MAX_FAT */
export function wolfFrames(fat = 0) {
  if (!cache.has(fat)) {
    const run = [wolfFrame({ legs: 0, fat }), wolfFrame({ legs: 1, fat })]
    const howl = wolfFrame({ howl: true, fat })
    cache.set(fat, {
      1: { run, stand: run[0], howl },
      [-1]: { run: run.map(flipped), stand: flipped(run[0]), howl: flipped(howl) },
    })
  }
  return cache.get(fat)
}
