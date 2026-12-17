import { PX, createPixelLayer, fixedLoop } from './pixelCanvas'

// One shared particle layer for sand, debris, water and steam. A particle is
// { x, y, vx, vy, colour, size?, gravity?, drag?, delay?, maxAge?, collide? }
// in CSS px and CSS px per step. `collide(p)` returning true removes it.
let layer = null
let stop = null
let particles = []
let step = 0

export const currentStep = () => step

export function addParticles(list) {
  for (const p of list) particles.push(p)
  if (layer) return
  layer = createPixelLayer({ zIndex: 900 })
  stop = fixedLoop(update, draw)
}

function update() {
  step++
  const w = window.innerWidth
  const h = window.innerHeight
  particles = particles.filter((p) => {
    if (p.delay > 0) {
      p.delay--
      return true
    }
    p.vy += p.gravity ?? 0.4
    if (p.drag) {
      p.vx *= p.drag
      p.vy *= p.drag
    }
    p.x += p.vx
    p.y += p.vy
    p.age = (p.age ?? 0) + 1
    if (p.maxAge && p.age > p.maxAge) return false
    if (p.collide?.(p)) return false
    return p.y < h + 20 && p.y > -200 && p.x > -50 && p.x < w + 50
  })
}

function draw() {
  const { ctx, canvas } = layer
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  for (const p of particles) {
    ctx.fillStyle = p.colour
    const size = p.size ?? 1
    ctx.fillRect(Math.round(p.x / PX), Math.round(p.y / PX), size, size)
  }
  if (particles.length) return true
  stop()
  layer.destroy()
  layer = null
  return false
}

export const pick = (list) => list[(Math.random() * list.length) | 0]
export const rand = (min, max) => min + Math.random() * (max - min)
