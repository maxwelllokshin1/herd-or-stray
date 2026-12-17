import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Bird } from '../effects/Critters'
import PixelFire from '../effects/PixelFire'
import WreckingBall, { KNOCKABLE } from '../effects/WreckingBall'
import { crumble, steam } from '../effects/debris'
import { playFart } from '../effects/fart'
import { startHose } from '../effects/hose'
import './PixelTitle.css'

// Letters only do their thing after being held this long.
const HOLD_MS = 400
// Moving further than this before the hold completes cancels it (so a finger
// that's really scrolling or dragging off doesn't trigger anything).
const HOLD_SLOP_PX = 12

// How long a letter holds its tilted pose. A literal single 60fps frame (~16ms)
// is too short to see, so this is one "frame" at a chunky sprite frame rate.
const TILT_FRAME_MS = 150
const TILT_DEGREES = 30
const MIN_WAIT_MS = 800
const MAX_WAIT_MS = 4000

const SHUFFLE_EVERY_MS = 120
// characters that stay in place while 'r' shuffles the title
const PINNED = new Set([' ', 'e'])
const SAND_RESPAWN_MS = 3500

const SPREAD_EVERY_MS = 700
const SPREAD_CHANCE = 0.35 // per burning letter, per spread tick
const DROPS_TO_PUT_OUT = 12

function randomBetween(min, max) {
  return min + Math.random() * (max - min)
}

function shuffleLetters(order, letters) {
  const slots = order.map((_, i) => i).filter((i) => !PINNED.has(letters[order[i]].char))
  const picked = slots.map((i) => order[i])
  for (let i = picked.length - 1; i > 0; i--) {
    const j = (Math.random() * (i + 1)) | 0
    ;[picked[i], picked[j]] = [picked[j], picked[i]]
  }
  const next = [...order]
  slots.forEach((slot, k) => (next[slot] = picked[k]))
  return next
}

function useRandomTilt(enabled) {
  const [tilt, setTilt] = useState(0)

  useEffect(() => {
    if (!enabled) return
    let timer
    const scheduleTilt = () => {
      timer = setTimeout(() => {
        setTilt(Math.random() < 0.5 ? -TILT_DEGREES : TILT_DEGREES)
        timer = setTimeout(() => {
          setTilt(0)
          scheduleTilt()
        }, TILT_FRAME_MS)
      }, randomBetween(MIN_WAIT_MS, MAX_WAIT_MS))
    }
    scheduleTilt()
    return () => {
      clearTimeout(timer)
      setTilt(0)
    }
  }, [enabled])

  return enabled ? tilt : 0
}

function Letter({ id, char, burning, hidden, pinned, actions }) {
  const ref = useRef(null)
  const tilt = useRandomTilt(!burning) // burning letters hold still
  const [charging, setCharging] = useState(false)
  const [sanded, setSanded] = useState(false)
  const [bird, setBird] = useState(null)
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const offsetRef = useRef(offset)
  const hold = useRef(null)
  const pinnedAt = useRef(null)
  const [pinShift, setPinShift] = useState({ x: 0, y: 0 })

  // While pinned (e during a shuffle) the letters around it change width, which
  // would slide it along the line. Measure its layout position (offsetLeft/Top
  // ignore transforms) after every reorder and shift it back to where it was.
  // No deps on purpose: the reorder happens in the parent.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const el = ref.current
    let shift = { x: 0, y: 0 }
    if (pinned) {
      pinnedAt.current ??= { x: el.offsetLeft, y: el.offsetTop }
      shift = { x: pinnedAt.current.x - el.offsetLeft, y: pinnedAt.current.y - el.offsetTop }
    } else {
      pinnedAt.current = null
    }
    // only sets state when the shift actually changes, so this settles
    if (shift.x !== pinShift.x || shift.y !== pinShift.y) setPinShift(shift)
  })

  useEffect(() => {
    if (!sanded) return
    const timer = setTimeout(() => setSanded(false), SAND_RESPAWN_MS)
    return () => clearTimeout(timer)
  }, [sanded])

  // if the letter unmounts mid-hold, stop whatever the hold started
  useEffect(() => () => hold.current?.finish(), [])

  const gone = hidden || sanded

  // runs once the letter has been held for HOLD_MS
  const activate = (h) => {
    const el = ref.current
    switch (char) {
      case 'H':
        h.onEnd = startHose({ getSource: () => el, getAim: () => h.pointer, onHit: actions.douse })
        break
      case 'e': {
        const base = offsetRef.current
        const from = h.pointer
        h.onMove = (p) => {
          offsetRef.current = { x: base.x + p.x - from.x, y: base.y + p.y - from.y }
          setOffset(offsetRef.current)
        }
        break
      }
      case 'r':
        actions.startShuffle()
        h.onEnd = actions.stopShuffle
        break
      case 'd':
        // one bird at a time
        setBird((current) => current ?? { fontSize: getComputedStyle(el).fontSize })
        break
      case 'o':
        playFart()
        break
      case 'S':
        crumble(el)
        setSanded(true)
        break
      case 't':
        // the whole title vanishes while t is held
        actions.setInvisible(true)
        h.onEnd = () => actions.setInvisible(false)
        break
      case 'a':
        actions.startWreck(el, id)
        break
      case 'y':
        actions.ignite(id)
        break
    }
  }

  const handlePointerDown = (e) => {
    if (gone || hold.current || e.button > 0) return
    e.preventDefault()

    const h = {
      start: { x: e.clientX, y: e.clientY },
      pointer: { x: e.clientX, y: e.clientY },
      active: false,
    }
    const onMove = (ev) => {
      if (ev.pointerId !== e.pointerId) return
      h.pointer = { x: ev.clientX, y: ev.clientY }
      if (h.active) h.onMove?.(h.pointer)
      else if (Math.hypot(h.pointer.x - h.start.x, h.pointer.y - h.start.y) > HOLD_SLOP_PX) h.finish()
    }
    const onUp = (ev) => {
      if (ev.pointerId === e.pointerId) h.finish()
    }
    h.finish = () => {
      clearTimeout(h.timer)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      h.onEnd?.()
      hold.current = null
      setCharging(false)
    }
    h.timer = setTimeout(() => {
      h.active = true
      setCharging(false)
      activate(h)
    }, HOLD_MS)

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    hold.current = h
    setCharging(true)
  }

  const classes = ['pixel-title__letter']
  if (char === 'e') classes.push('is-draggable')
  if (burning) classes.push('is-burning')
  if (gone) classes.push('is-gone')

  return (
    <>
      <span
        ref={ref}
        className={classes.join(' ')}
        style={{
          '--tilt': `${tilt}deg`,
          '--x': `${offset.x + pinShift.x}px`,
          '--y': `${offset.y + pinShift.y}px`,
          '--hold-ms': `${HOLD_MS}ms`,
        }}
        data-letter={id}
        {...(burning ? { 'data-burning': id } : {})}
        {...(gone ? {} : { [KNOCKABLE]: '' })}
        onPointerDown={handlePointerDown}
        onContextMenu={(e) => e.preventDefault()}
      >
        {char}
        {charging && <span className="pixel-title__hold" aria-hidden="true" />}
        {burning && <PixelFire />}
      </span>
      {bird && <Bird getTarget={() => ref.current} fontSize={bird.fontSize} onDone={() => setBird(null)} />}
    </>
  )
}

export default function PixelTitle({ text }) {
  const [letters] = useState(() => [...text].map((char, id) => ({ id, char })))
  const [order, setOrder] = useState(() => letters.map((_, i) => i))
  const [burning, setBurning] = useState(() => new Set())
  const [wreck, setWreck] = useState(null)
  const [shuffling, setShuffling] = useState(false)
  const [invisible, setInvisible] = useState(false)
  const shuffleTimer = useRef(null)
  const orderRef = useRef(order)
  const drops = useRef({})

  useEffect(() => {
    orderRef.current = order
  }, [order])

  useEffect(() => () => clearInterval(shuffleTimer.current), [])

  // fire jumps to the letters next to a burning one, held or not
  const anyBurning = burning.size > 0
  useEffect(() => {
    if (!anyBurning) return
    const timer = setInterval(() => {
      setBurning((current) => {
        const next = new Set(current)
        const ord = orderRef.current
        for (const id of current) {
          if (Math.random() > SPREAD_CHANCE) continue
          const at = ord.indexOf(id)
          const sides = [-1, 1].filter((dir) => ord[at + dir] !== undefined)
          const dir = sides[(Math.random() * sides.length) | 0]
          let j = at + dir
          if (letters[ord[j]]?.char === ' ') j += dir // sparks can jump a gap
          if (ord[j] !== undefined) next.add(ord[j])
        }
        return next.size === current.size ? current : next
      })
    }, SPREAD_EVERY_MS)
    return () => clearInterval(timer)
  }, [anyBurning, letters])

  const actions = {
    setInvisible,
    startShuffle() {
      const shuffle = () => setOrder((current) => shuffleLetters(current, letters))
      setShuffling(true)
      shuffle()
      clearInterval(shuffleTimer.current)
      shuffleTimer.current = setInterval(shuffle, SHUFFLE_EVERY_MS)
    },
    stopShuffle() {
      clearInterval(shuffleTimer.current)
      shuffleTimer.current = null
      setShuffling(false)
      setOrder(letters.map((_, i) => i))
    },
    startWreck(el, id) {
      if (wreck) return
      const rect = el.getBoundingClientRect()
      setWreck({
        id,
        label: el.firstChild.textContent,
        start: { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 },
      })
    },
    ignite(id) {
      setBurning((current) => new Set(current).add(id))
    },
    // one water drop landed on letter `id`
    douse(id) {
      const key = Number(id)
      drops.current[key] = (drops.current[key] ?? 0) + 1
      if (drops.current[key] < DROPS_TO_PUT_OUT) return
      drops.current[key] = 0
      const el = document.querySelector(`[data-letter="${key}"]`)
      if (el) steam(el.getBoundingClientRect())
      setBurning((current) => {
        const next = new Set(current)
        next.delete(key)
        return next
      })
    },
  }

  return (
    <>
      <h1 className={invisible ? 'pixel-title is-invisible' : 'pixel-title'} aria-label={text}>
        {order.map((index) => {
          const { id, char } = letters[index]
          if (char === ' ') {
            return (
              <span key={id} className="pixel-title__space" aria-hidden="true">
                {' '}
              </span>
            )
          }
          return (
            <Letter
              key={id}
              id={id}
              char={char}
              burning={burning.has(id)}
              hidden={wreck?.id === id}
              pinned={shuffling && PINNED.has(char)}
              actions={actions}
            />
          )
        })}
      </h1>

      {wreck && <WreckingBall start={wreck.start} label={wreck.label} onDone={() => setWreck(null)} />}
    </>
  )
}
