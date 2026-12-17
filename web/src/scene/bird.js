import birdUrl from '../assets/sprites/ireland_bird.png'
import { canvas, flipped } from './pixels'

const SIZE = 32 // ireland_bird.png is 32x32 pixel art, saved at 4x
const PAD_TOP = 4 // room above the bird for a raised wing
const PAD_BOTTOM = 3 // and below it for a lowered one

let cached = null

/**
 * Animation frames built from the single perched bird sprite, facing right
 * (index 1) and left (index -1):
 *   perch: [still, bob]
 *   fly:   [wing up, wing level, wing down, wing level] (legs tucked away)
 * The wing is found by colour (anything that isn't outline, body, or legs in
 * the lower part of the bird), so edits to the PNG carry over.
 */
export function loadBirdFrames() {
  cached ??= new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      const src = canvas(SIZE, SIZE)
      const g = src.getContext('2d', { willReadFrequently: true })
      g.imageSmoothingEnabled = false
      g.drawImage(img, 0, 0, SIZE, SIZE)
      const d = g.getImageData(0, 0, SIZE, SIZE).data
      const pixel = (x, y) => {
        const i = (y * SIZE + x) * 4
        return d[i + 3] < 128 ? null : [d[i], d[i + 1], d[i + 2], 255]
      }
      const key = (c) => c.join(',')

      // bounding box and most common colour (the body)
      let x0 = SIZE
      let y0 = SIZE
      let x1 = -1
      let y1 = -1
      const counts = new Map()
      for (let y = 0; y < SIZE; y++) {
        for (let x = 0; x < SIZE; x++) {
          const c = pixel(x, y)
          if (!c) continue
          x0 = Math.min(x0, x)
          y0 = Math.min(y0, y)
          x1 = Math.max(x1, x)
          y1 = Math.max(y1, y)
          counts.set(key(c), (counts.get(key(c)) ?? 0) + 1)
        }
      }
      const body = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0].split(',').map(Number)
      const w = x1 - x0 + 1
      const h = y1 - y0 + 1

      // classify every pixel of the bird
      const parts = []
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const c = pixel(x, y)
          if (!c) continue
          const isOutline = c[0] + c[1] + c[2] === 0
          const isLeg = y === y1
          const isWing = !isOutline && !isLeg && key(c) !== key(body) && y - y0 >= h * 0.35
          parts.push({ x: x - x0, y: y - y0, c, kind: isLeg ? 'leg' : isWing ? 'wing' : 'body' })
        }
      }

      const make = ({ legs = true, bob = 0, wing = 0 }) => {
        const out = canvas(w, h + PAD_TOP + PAD_BOTTOM)
        const ctx = out.getContext('2d')
        const data = ctx.createImageData(out.width, out.height)
        const put = (x, y, c) => {
          if (x < 0 || y < 0 || x >= out.width || y >= out.height) return
          data.data.set(c, (y * out.width + x) * 4)
        }
        for (const p of parts) {
          if (p.kind === 'leg') {
            if (legs) put(p.x, p.y + PAD_TOP, p.c)
          } else if (p.kind === 'wing' && wing) {
            put(p.x, p.y + PAD_TOP + bob, body) // where the wing was
          } else {
            put(p.x, p.y + PAD_TOP + bob, p.c)
          }
        }
        if (wing) for (const p of parts) if (p.kind === 'wing') put(p.x, p.y + PAD_TOP + wing, p.c)
        ctx.putImageData(data, 0, 0)
        return out
      }

      const right = {
        perch: [make({}), make({ bob: 1 })],
        fly: [make({ legs: false, wing: -4 }), make({ legs: false }), make({ legs: false, wing: 3 }), make({ legs: false })],
      }
      const left = {
        perch: right.perch.map(flipped),
        fly: right.fly.map(flipped),
      }
      resolve({ 1: right, [-1]: left, width: w, height: h + PAD_TOP + PAD_BOTTOM, padBottom: PAD_BOTTOM })
    }
    img.onerror = reject
    img.src = birdUrl
  })
  return cached
}
