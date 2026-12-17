import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { loadBirdFrames } from '../scene/bird'
import './Critters.css'

const TICK_MS = 80 // ~12fps, sprite-style movement
const FLY_TICKS = 18
const PERCH_TICKS = 40

const lerp = (a, b, t) => a + (b - a) * t

// Draws one of the bird's canvas frames, scaled with the font like the
// other sprites (one sprite pixel = 0.075em).
function BirdFrame({ frame }) {
  const ref = useRef(null)
  useEffect(() => {
    const c = ref.current
    if (c.width !== frame.width) c.width = frame.width
    if (c.height !== frame.height) c.height = frame.height
    const g = c.getContext('2d')
    g.clearRect(0, 0, c.width, c.height)
    g.drawImage(frame, 0, 0)
  }, [frame])
  return (
    <canvas
      ref={ref}
      className="critter__canvas"
      style={{ width: `${frame.width * 0.075}em`, height: `${frame.height * 0.075}em` }}
    />
  )
}

/**
 * A bird (sprites/bird) flies in from off screen, perches on
 * `getTarget()` for a few seconds (following it as it tilts or moves), then
 * flies off the other way.
 */
export function Bird({ getTarget, fontSize, onDone }) {
  const onDoneRef = useRef(onDone)
  const [view, setView] = useState(null)

  useEffect(() => {
    onDoneRef.current = onDone
  })

  useEffect(() => {
    let id
    let cancelled = false
    loadBirdFrames().then((frames) => {
      if (cancelled) return
      const unit = parseFloat(fontSize) * 0.075
      const perchPoint = () => {
        const r = getTarget().getBoundingClientRect()
        // feet sit on the top of the glyph; frames have padding under the feet
        return { x: r.left + r.width / 2, y: r.top + r.height * 0.22 + frames.padBottom * unit }
      }
      const fromLeft = Math.random() < 0.5
      const facing = fromLeft ? 1 : -1
      const first = perchPoint()
      const start = { x: fromLeft ? -60 : window.innerWidth + 60, y: Math.min(-30, first.y - 150) }
      const end = { x: fromLeft ? window.innerWidth + 60 : -60, y: -60 }
      let tick = 0
      let leaving = null

      id = setInterval(() => {
        tick++
        const perch = perchPoint()
        const flap = frames[facing].fly[tick % frames[facing].fly.length]
        if (tick <= FLY_TICKS) {
          const t = tick / FLY_TICKS
          setView({
            x: lerp(start.x, perch.x, t),
            y: lerp(start.y, perch.y, t) - Math.sin(Math.PI * t) * 40,
            frame: flap,
          })
        } else if (tick <= FLY_TICKS + PERCH_TICKS) {
          setView({ ...perch, frame: frames[facing].perch[Math.random() < 0.25 ? 1 : 0] ?? frames[facing].perch[0] })
        } else {
          leaving ??= perch
          const t = (tick - FLY_TICKS - PERCH_TICKS) / FLY_TICKS
          if (t > 1) {
            clearInterval(id)
            onDoneRef.current()
            return
          }
          setView({
            x: lerp(leaving.x, end.x, t),
            y: lerp(leaving.y, end.y, t) - Math.sin(Math.PI * t) * 30,
            frame: flap,
          })
        }
      }, TICK_MS)
    })
    return () => {
      cancelled = true
      clearInterval(id)
    }
    // the flight path is planned once, when the bird is called
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (!view) return null
  return createPortal(
    <div className="critter" style={{ left: view.x, top: view.y, fontSize }}>
      <BirdFrame frame={view.frame} />
    </div>,
    document.body,
  )
}
