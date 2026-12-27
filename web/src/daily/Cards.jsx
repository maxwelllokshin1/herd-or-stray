// The cards themselves: the turn (tap or swipe), the backs, the little deck
// that keeps track of the night, the Stray Line, and the rules in two banners.
// Used by the daily, Unlimited, friends mode and the tutorial, so they all look the same.
import { useRef, useState, useEffect } from 'react'
import { iconUrl } from '../components/icons'
import { SideBanner } from './QuestionCard'
import Sticker from './Sticker'
import { FLIP_MS } from './moves'
import './Cards.css'

const SWIPE_FROM = 35 // degrees: let go past this and it turns over

/**
 * Holds a card and moves it. `turn` is null or { kind, from, dir }:
 *   out / in     the two halves of a flip (from: degrees it's already at)
 *   toss / deal  off the table, and a new one from the deck
 * With `onSwipe` you can also drag it round with a finger or the mouse.
 */
export function FlipCard({ turn, onSwipe, children }) {
  const card = useRef(null)
  const drag = useRef(null)
  const down = (e) => {
    if (onSwipe && !turn && e.button === 0) drag.current = { x: e.clientX, id: e.pointerId, on: false, deg: 0 }
  }
  const move = (e) => {
    const d = drag.current
    if (!d || e.pointerId !== d.id) return
    const dx = e.clientX - d.x
    if (!d.on) {
      if (Math.abs(dx) < 10) return
      d.on = true
      card.current.setPointerCapture(d.id) // (and the button under it isn't pressed)
    }
    d.deg = Math.max(-88, Math.min(88, dx / 2))
    card.current.style.transform = `rotateY(${d.deg}deg)`
  }
  const up = () => {
    const d = drag.current
    drag.current = null
    if (!d?.on) return
    card.current.style.transform = ''
    if (Math.abs(d.deg) >= SWIPE_FROM) onSwipe?.(d.deg)
  }
  return (
    <div className="flip">
      <div
        ref={card}
        className={`flip__card${turn ? ` flip__card--${turn.kind}` : ''}${onSwipe ? ' flip__card--swipe' : ''}`}
        style={turn ? { '--from': `${turn.from ?? 0}deg`, '--dir': turn.dir ?? 1 } : undefined}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
      >
        {children}
      </div>
    </div>
  )
}

/** The back of a card: purple, with the day's icon all over it. */
export function CardBack({ icon, children, className = '', ...rest }) {
  return (
    <section className={`daily-card card-back ${className}`} style={{ '--icon': `url("${iconUrl(icon)}")` }} {...rest}>
      {children}
    </section>
  )
}

/** Three cards face down, fanned out: what you're about to play. */
export function Fan({ icon }) {
  return (
    <div className="fan" aria-hidden="true" style={{ '--icon': `url("${iconUrl(icon)}")` }}>
      <span />
      <span />
      <span />
    </div>
  )
}

/**
 * The night so far: a little card for each one, its Herd half green and its
 * Stray half purple once they're answered. `points`: with each card's score;
 * `golden`: the last one is friends mode's golden card.
 */
export function Deck({ questions, active, points = false, golden = false }) {
  const cards = [...new Set(questions.map((q) => q.card))]
  return (
    <span className={`deck${points ? ' deck--big' : ''}`} role="img" aria-label={active ? `Card ${active} of ${cards.length}` : `${cards.length} cards`}>
      {cards.map((n) => {
        const sides = questions.filter((q) => q.card === n)
        return (
          <span key={n} className={`deck__card${n === active ? ' is-active' : ''}${golden && n === cards.at(-1) ? ' is-golden' : ''}`}>
            {sides.map((q) => (
              <span key={q.position} className={`deck__side${q.state === 'locked' ? ` deck__side--${q.label}` : ''}`} />
            ))}
            {points && <b className="deck__points">{sides.reduce((s, q) => s + (q.points ?? 0), 0)}</b>}
          </span>
        )
      })}
    </span>
  )
}

/** What each side asks for. */
export function Rules() {
  return (
    <div className="rules">
      <SideBanner label="herd" />
      <SideBanner label="stray" />
    </div>
  )
}

// where an answer stands on the line, by its side and points (it follows from
// how it ranked: see judge() in api scoring.js)
const SPOTS = {
  herd: { 120: 5, 90: 20, 60: 38, 30: 66 },
  stray: { 30: 14, 60: 34, 90: 64, 120: 95 },
}

/**
 * The Stray Line: a strip of meadow from "everyone says it" to "nobody says
 * it". Your sheep runs to where your Herd answer stands, your wolf to where
 * your Stray one does: the further apart, the better the flip.
 */
export function StrayLine({ sides }) {
  return (
    <div className="stray-line">
      {sides.map((q) => {
        const at = q.timedOut ? 0 : (SPOTS[q.label][q.points] ?? 0)
        return (
          <div key={q.position} className={`stray-line__lane stray-line__lane--${q.label}`}>
            <span className="stray-line__runner" style={{ '--at': at / 100 }}>
              <Sticker name={q.timedOut ? 'z' : q.label === 'herd' ? 'sheep' : 'wolf'} />
            </span>
          </div>
        )
      })}
      <p className="stray-line__ends">
        <span>Everyone says it</span>
        <span>Nobody says it</span>
      </p>
    </div>
  )
}

/** The tutorial's demo: one question, turning over and back. */
export function FlipDemo() {
  const [side, setSide] = useState('herd')
  const [turn, setTurn] = useState(null)
  useEffect(() => {
    const timers = [
      setTimeout(() => setTurn({ kind: 'out' }), 2200),
      setTimeout(() => {
        setSide((s) => (s === 'herd' ? 'stray' : 'herd'))
        setTurn({ kind: 'in' })
      }, 2200 + FLIP_MS),
    ]
    return () => timers.forEach(clearTimeout)
  }, [side])
  return (
    <FlipCard turn={turn}>
      <section className={`daily-card daily-card--${side}`}>
        <SideBanner label={side} />
        <p className="daily-card__prompt">Name a fruit.</p>
        <p className="daily-card__answer">{side === 'herd' ? 'Apple' : 'Kumquat'}</p>
      </section>
    </FlipCard>
  )
}
