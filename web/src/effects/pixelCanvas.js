// Full-viewport canvas drawn at low resolution and scaled up by an exact whole
// number (PX) without smoothing, so everything drawn on it is chunky pixels.
// Coordinates passed around the effects are CSS px; divide by PX to draw.
export const PX = 4

export function createPixelLayer({ zIndex = 1000 } = {}) {
  // the wrapper clips the canvas, which can be up to PX-1 px bigger than the
  // viewport so that scaling stays a whole number
  const wrapper = document.createElement('div')
  Object.assign(wrapper.style, {
    position: 'fixed',
    top: '0',
    left: '0',
    right: '0',
    bottom: '0',
    overflow: 'hidden',
    pointerEvents: 'none',
    zIndex: String(zIndex),
  })

  const canvas = document.createElement('canvas')
  canvas.className = 'pixel-layer'
  canvas.style.display = 'block'
  wrapper.appendChild(canvas)
  document.body.appendChild(wrapper)

  const ctx = canvas.getContext('2d')
  const resize = () => {
    canvas.width = Math.ceil(window.innerWidth / PX)
    canvas.height = Math.ceil(window.innerHeight / PX)
    canvas.style.width = `${canvas.width * PX}px`
    canvas.style.height = `${canvas.height * PX}px`
    ctx.imageSmoothingEnabled = false
  }
  resize()
  window.addEventListener('resize', resize)
  window.visualViewport?.addEventListener('resize', resize)

  return {
    canvas,
    ctx,
    destroy() {
      window.removeEventListener('resize', resize)
      window.visualViewport?.removeEventListener('resize', resize)
      wrapper.remove()
    },
  }
}

// Runs `update` at a fixed 60 steps per second however fast the screen
// refreshes (60Hz, 120Hz phones, ...) and `draw` once after each step (a
// faster screen would only be shown the same picture twice). Return false from `draw` to stop. Returns a stop function.
export function fixedLoop(update, draw) {
  const STEP = 1000 / 60
  const HALF = STEP / 2
  let last = 0
  let acc = 0
  let raf = requestAnimationFrame(function tick(now) {
    if (!last) last = now
    // A screen's frames never arrive exactly on time. Unless they're rounded to
    // the nearest half step, some frames get no step and the next gets two: a stutter.
    const passed = Math.min(100, now - last) // (don't spiral after a background tab)
    const even = Math.round(passed / HALF) * HALF
    acc += even > 0 && Math.abs(passed - even) < 1.5 ? even : passed
    last = now
    let moved = false
    while (acc >= STEP - 0.01) {
      update()
      acc -= STEP
      moved = true
    }
    if (moved && draw() === false) return
    raf = requestAnimationFrame(tick)
  })
  return () => cancelAnimationFrame(raf)
}
