import { addParticles, pick, rand } from './particles'
import { rasterize } from './rasterize'

const SAND = ['#e8cf8f', '#d8b36a', '#c79a4b', '#b5843a']
const STEAM = ['#e4e8ee', '#c9d0d9', '#aab3bf']

// The element's pixels turn to sand and pour off the bottom of the screen,
// top rows first. Hiding the element is up to the caller.
export function crumble(el) {
  addParticles(
    rasterize(el).map((c) => ({
      x: c.x,
      y: c.y,
      vx: rand(-0.3, 0.3),
      vy: 0,
      gravity: 0.15,
      delay: c.row * 2 + rand(0, 20),
      colour: pick(SAND),
    })),
  )
}

// The element bursts into its own pixels, flung outward and along (vx, vy).
export function explode(el, vx = 0, vy = 0) {
  const rect = el.getBoundingClientRect()
  const cx = rect.left + rect.width / 2
  const cy = rect.top + rect.height / 2
  addParticles(
    rasterize(el).map((c) => ({
      x: c.x,
      y: c.y,
      vx: (c.x - cx) * 0.08 + vx * 0.4 + rand(-2, 2),
      vy: (c.y - cy) * 0.08 + vy * 0.4 - rand(2, 6),
      gravity: 0.35,
      colour: c.colour,
    })),
  )
}

// A puff of steam rising from a rect.
export function steam(rect) {
  addParticles(
    Array.from({ length: 18 }, () => ({
      x: rand(rect.left, rect.right),
      y: rand(rect.top, rect.bottom),
      vx: rand(-0.6, 0.6),
      vy: rand(-1.6, -0.6),
      gravity: -0.03,
      drag: 0.97,
      maxAge: rand(30, 60),
      colour: pick(STEAM),
      size: Math.random() < 0.4 ? 2 : 1,
    })),
  )
}
