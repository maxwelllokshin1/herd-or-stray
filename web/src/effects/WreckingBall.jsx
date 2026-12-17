import { useEffect, useRef } from 'react'
import { explode } from './debris'
import { PX, createPixelLayer, fixedLoop } from './pixelCanvas'

const GRAVITY = 0.5 // CSS px per step²
const DAMPING = 0.995
const SMASH_SPEED = 4 // ball must be moving at least this fast to smash things
const GRAB_SLOP = 10

// Anything with this attribute gets smashed to pixels by the ball. Smashed
// elements get `data-exploded`, which hides them (see index.css) until the
// ball is put away.
export const KNOCKABLE = 'data-knockable'
const TARGETS = `[${KNOCKABLE}]:not([data-exploded])`

/**
 * A ball on a chain hanging from the top of the screen. Drag and fling it
 * (mouse or touch) to smash page elements into pixels. Tap it without
 * dragging to put it away, which also brings everything back.
 */
export default function WreckingBall({ start, label, onDone }) {
  const onDoneRef = useRef(onDone)
  useEffect(() => {
    onDoneRef.current = onDone
  })

  // start/label are only read once, when the ball spawns
  useEffect(() => {
    const layer = createPixelLayer({ zIndex: 1000 })
    const shortSide = Math.min(window.innerWidth, window.innerHeight)
    const radius = Math.round(Math.min(32, Math.max(16, shortSide * 0.06)) / PX) * PX
    const anchor = { x: start.x, y: -radius }
    const length = Math.max(start.y - anchor.y, window.innerHeight * 0.6)
    const pos = { x: start.x, y: start.y }
    const prev = { x: start.x - 6, y: start.y } // tiny nudge so it starts swinging

    const smashed = new Set()
    let drag = null
    let swallowClick = false

    // stop the page scrolling/zooming under a finger while the ball is out
    const root = document.documentElement
    const oldTouchAction = root.style.touchAction
    root.style.touchAction = 'none'
    // and stop flings from selecting page text
    root.classList.add('no-select')

    const hits = (rect) => {
      const cx = Math.max(rect.left, Math.min(pos.x, rect.right))
      const cy = Math.max(rect.top, Math.min(pos.y, rect.bottom))
      return (pos.x - cx) ** 2 + (pos.y - cy) ** 2 < radius ** 2
    }

    const update = () => {
      if (drag) {
        prev.x = pos.x
        prev.y = pos.y
        pos.x = drag.x
        pos.y = drag.y
      } else {
        const vx = (pos.x - prev.x) * DAMPING
        const vy = (pos.y - prev.y) * DAMPING
        prev.x = pos.x
        prev.y = pos.y
        pos.x += vx
        pos.y += vy + GRAVITY
      }

      // chain: can go slack, but never longer than `length`
      const dx = pos.x - anchor.x
      const dy = pos.y - anchor.y
      const dist = Math.hypot(dx, dy)
      if (dist > length) {
        pos.x = anchor.x + (dx / dist) * length
        pos.y = anchor.y + (dy / dist) * length
      }

      const vx = pos.x - prev.x
      const vy = pos.y - prev.y
      if (Math.hypot(vx, vy) < SMASH_SPEED) return
      for (const el of document.querySelectorAll(TARGETS)) {
        if (!hits(el.getBoundingClientRect())) continue
        explode(el, vx, vy)
        el.setAttribute('data-exploded', '')
        smashed.add(el)
      }
    }

    const draw = () => {
      const { ctx, canvas } = layer
      ctx.clearRect(0, 0, canvas.width, canvas.height)

      // chain links
      const ax = anchor.x / PX
      const ay = anchor.y / PX
      const bx = pos.x / PX
      const by = (pos.y - radius) / PX
      const links = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 2))
      for (let i = 0; i <= links; i++) {
        const t = i / links
        ctx.fillStyle = i % 2 ? '#8d8d99' : '#55555f'
        ctx.fillRect(Math.round(ax + (bx - ax) * t), Math.round(ay + (by - ay) * t), 1, 1)
      }

      // ball, shaded per pixel
      const r = radius / PX
      const cx = Math.round(pos.x / PX)
      const cy = Math.round(pos.y / PX)
      for (let y = -r; y <= r; y++) {
        for (let x = -r; x <= r; x++) {
          const d = x * x + y * y
          if (d > r * r) continue
          let colour = '#3b3b45'
          if (d > (r - 1) * (r - 1)) colour = '#16161c'
          else if ((x + r * 0.35) ** 2 + (y + r * 0.35) ** 2 < (r * 0.3) ** 2) colour = '#9a9aa8'
          else if ((x + r * 0.2) ** 2 + (y + r * 0.2) ** 2 < (r * 0.6) ** 2) colour = '#5c5c69'
          ctx.fillStyle = colour
          ctx.fillRect(cx + x, cy + y, 1, 1)
        }
      }
      ctx.fillStyle = '#16161c'
      ctx.fillRect(cx - 1, cy - r - 2, 3, 2) // shackle

      ctx.fillStyle = '#ffffff'
      ctx.font = `${Math.round(r * 1.4)}px KiwiSoda, monospace`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(label, cx, cy)
      return true
    }

    const stopLoop = fixedLoop(update, draw)

    const overBall = (e) => Math.hypot(e.clientX - pos.x, e.clientY - pos.y) < radius + GRAB_SLOP

    const onPointerDown = (e) => {
      if (!overBall(e)) return
      e.preventDefault()
      e.stopPropagation()
      drag = { x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY, at: performance.now(), id: e.pointerId }
      root.style.cursor = 'grabbing'
    }
    const onPointerMove = (e) => {
      if (drag) {
        if (e.pointerId !== drag.id) return
        drag.x = e.clientX
        drag.y = e.clientY
      } else if (e.pointerType === 'mouse') {
        root.style.cursor = overBall(e) ? 'grab' : ''
      }
    }
    const onPointerUp = (e) => {
      if (!drag || e.pointerId !== drag.id) return
      const tapped = Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < 8 && performance.now() - drag.at < 300
      drag = null
      swallowClick = true
      root.style.cursor = ''
      // a click (if one follows) fires right after pointerup, before this
      setTimeout(() => {
        swallowClick = false
        if (tapped) onDoneRef.current()
      }, 0)
    }
    // a drag that ends on a button would otherwise also click it
    const onClick = (e) => {
      if (!swallowClick) return
      swallowClick = false
      e.preventDefault()
      e.stopPropagation()
    }

    window.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('pointercancel', onPointerUp)
    window.addEventListener('click', onClick, true)

    return () => {
      stopLoop()
      layer.destroy()
      for (const el of smashed) el.removeAttribute('data-exploded')
      root.style.cursor = ''
      root.style.touchAction = oldTouchAction
      root.classList.remove('no-select')
      window.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerUp)
      window.removeEventListener('pointercancel', onPointerUp)
      window.removeEventListener('click', onClick, true)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return null
}
