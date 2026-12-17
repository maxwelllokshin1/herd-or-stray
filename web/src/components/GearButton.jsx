import { useEffect, useRef } from 'react'
import { KNOCKABLE } from '../effects/WreckingBall'
import { gearUrl, loadGearFrames } from './gear'
import './GearButton.css'

const IDLE_FPS = 5
const BUSY_FPS = 14 // hovered or focused

export default function GearButton({ onClick }) {
  const canvasRef = useRef(null)
  const busy = useRef(false)

  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    const ctx = canvasRef.current.getContext('2d')
    let frames = null
    let index = 0
    let last = 0
    let raf

    const tick = (now) => {
      raf = requestAnimationFrame(tick)
      if (!frames || now - last < 1000 / (busy.current ? BUSY_FPS : IDLE_FPS)) return
      last = now
      index = (index + 1) % frames.length
      ctx.putImageData(frames[index], 0, 0)
    }

    let cancelled = false
    loadGearFrames().then((f) => {
      if (cancelled) return
      frames = f
      canvasRef.current.style.backgroundImage = 'none'
      ctx.putImageData(frames[0], 0, 0)
      raf = requestAnimationFrame(tick)
    })
    return () => {
      cancelled = true
      cancelAnimationFrame(raf)
    }
  }, [])

  const setBusy = (value) => () => {
    busy.current = value
  }

  return (
    <button
      type="button"
      className="gear-button"
      aria-label="Settings"
      title="Settings"
      onClick={onClick}
      onPointerEnter={setBusy(true)}
      onPointerLeave={setBusy(false)}
      onFocus={setBusy(true)}
      onBlur={setBusy(false)}
      {...{ [KNOCKABLE]: '' }}
    >
      {/* the original drawing shows until the turning frames are ready (and stays, with reduced motion) */}
      <canvas ref={canvasRef} width="32" height="32" style={{ backgroundImage: `url(${gearUrl})` }} />
    </button>
  )
}
