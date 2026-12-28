// The cards themselves: the slap that turns one over, the backs, the little deck
// that keeps track of the game, the Stray Line, and the rules in two banners.
// Used by the daily, Unlimited, friends mode and the tutorial, so they all look the same.
import { useEffect, useState } from 'react'
import { iconUrl } from '../components/icons'
import { handArt } from '../scene/handArt'
import { Example, SideBanner } from './QuestionCard'
import Sticker from './Sticker'
import { isStill, useCardMoves } from './moves'
import { MAX_POINTS } from './titles'
import './Cards.css'

/**
 * Holds a card and moves it. `turn` is null or { kind } (see useCardMoves):
 *   slap         a hand swings in and slaps it round: the first half of a flip
 *   in           the other half: the new side comes round
 *   toss / deal  off the table, and a new one from the deck
 */
export function FlipCard({ turn, children }) {
  const slap = turn?.kind === 'slap' && !isStill() && handArt()
  return (
    <>
      {slap && <span className="slap-lines" aria-hidden="true" style={{ backgroundImage: `url("${slap.lines}")` }} />}
      <div className="flip">
        <div className={`flip__card${turn ? ` flip__card--${turn.kind}` : ''}`}>{children}</div>
        {slap && (
          <div className="slap" aria-hidden="true">
            <img className="slap__burst" src={slap.burst[0]} alt="" />
            <img className="slap__burst slap__burst--2" src={slap.burst[1]} alt="" />
            <img className="slap__hand" src={slap.hand} alt="" />
          </div>
        )}
      </div>
    </>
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
 * The game so far: a little card for each one, its Herd half green and its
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

const MARKS = [30, 60, 90, 120]
const SIDE = {
  herd: { arrow: '\u25c0', sticker: 'sheep', about: 'Everyone says it' },
  stray: { arrow: '\u25b6', sticker: 'wolf', about: 'Nobody says it' },
}

/**
 * How well you did, from the middle out: 0 is the post in the middle. Your
 * sheep walks left with your Herd answer's points and your wolf right with your
 * Stray one's, so the further apart they end up, the better the flip.
 */
export function StrayLine({ sides }) {
  const of = Object.fromEntries(sides.map((q) => [q.label, q]))
  const both = ['herd', 'stray'].filter((label) => of[label])
  const got = (label) => of[label].points ?? 0
  return (
    <div className="stray-line" role="img" aria-label={both.map((label) => `${label === 'herd' ? 'Herd' : 'Stray'}: ${got(label)} of ${MAX_POINTS}`).join('. ')}>
      <p className="stray-line__ends">
        {both.map((label) => (
          <span key={label}>
            <b>{SIDE[label].arrow}</b> {SIDE[label].about}
          </span>
        ))}
      </p>
      <div className="stray-line__track">
        {both.map((label) => (
          <div key={label} className={`stray-line__half stray-line__half--${label}${got(label) >= MAX_POINTS ? ' is-full' : ''}`} style={{ '--at': got(label) / MAX_POINTS }}>
            <span className="stray-line__fill" />
            <span className="stray-line__runner">
              <Sticker name={of[label].timedOut ? 'z' : SIDE[label].sticker} />
            </span>
          </div>
        ))}
        <span className="stray-line__post" />
      </div>
      <div className="stray-line__marks">
        {both.map((label) => (
          <div key={label} className={`stray-line__half stray-line__half--${label}`}>
            {MARKS.map((n) => (
              <span key={n} className={got(label) === n ? 'is-here' : ''} style={{ '--at': n / MAX_POINTS }}>
                {n}
              </span>
            ))}
          </div>
        ))}
        <span className={`stray-line__zero${both.some((label) => !got(label)) ? ' is-here' : ''}`}>0</span>
      </div>
    </div>
  )
}

/** The tutorial's demo: one question, slapped over and back. */
export function FlipDemo() {
  const [side, setSide] = useState('herd')
  const [turn, move] = useCardMoves()
  useEffect(() => {
    const t = setTimeout(() => move('slap', 'in', () => setSide((s) => (s === 'herd' ? 'stray' : 'herd'))), 2200)
    return () => clearTimeout(t)
  }, [side, move])
  return (
    <FlipCard turn={turn}>
      <section className={`daily-card daily-card--${side}`}>
        <SideBanner label={side} />
        <p className="daily-card__prompt">Name a fruit.</p>
        <Example name="Apple" />
        <p className="daily-card__answer">{side === 'herd' ? 'Banana' : 'Kumquat'}</p>
      </section>
    </FlipCard>
  )
}
