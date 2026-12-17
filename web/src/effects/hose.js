import { fixedLoop } from './pixelCanvas'
import { addParticles, currentStep, pick, rand } from './particles'

const WATER = ['#2f6fd6', '#4fa8ff', '#8fd0ff', '#4fa8ff', '#ffffff']
const PER_STEP = 3
const SPEED = 10 // CSS px per step
const SPREAD = 0.14 // radians
const DEFAULT_ANGLE = -0.35 // a bit above horizontal, to the right

// Water hits anything marked data-burning; aim at its flame (or the element).
let targets = []
let targetsStep = -1
function burningTargets() {
  const step = currentStep()
  if (step !== targetsStep) {
    targetsStep = step
    targets = [...document.querySelectorAll('[data-burning]')].map((el) => ({
      id: el.dataset.burning,
      rect: (el.querySelector('.pixel-fire') ?? el).getBoundingClientRect(),
    }))
  }
  return targets
}

/**
 * Sprays water from `getSource()`'s rect toward `getAim()` (a point in CSS px)
 * until the returned stop function is called. Calls `onHit(id)` for every
 * drop that lands on a burning element.
 */
export function startHose({ getSource, getAim, onHit }) {
  const collide = (p) => {
    for (const t of burningTargets()) {
      const r = t.rect
      if (p.x >= r.left && p.x <= r.right && p.y >= r.top && p.y <= r.bottom) {
        onHit(t.id)
        return true
      }
    }
    return false
  }

  const spray = () => {
    const src = getSource().getBoundingClientRect()
    const ox = src.left + src.width / 2
    const oy = src.top + src.height / 2
    const aim = getAim()
    const dx = aim.x - ox
    const dy = aim.y - oy
    const angle = Math.hypot(dx, dy) < src.width ? DEFAULT_ANGLE : Math.atan2(dy, dx)
    // nozzle sits just outside the letter, on the side it's aiming
    const nx = ox + Math.cos(angle) * src.width * 0.6
    const ny = oy + Math.sin(angle) * src.height * 0.3

    const drops = []
    for (let i = 0; i < PER_STEP; i++) {
      const a = angle + rand(-SPREAD / 2, SPREAD / 2)
      const s = SPEED * rand(0.85, 1.15)
      drops.push({
        x: nx,
        y: ny,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        gravity: 0.3,
        colour: pick(WATER),
        size: Math.random() < 0.3 ? 2 : 1,
        collide,
      })
    }
    addParticles(drops)
  }

  return fixedLoop(spray, () => true)
}
