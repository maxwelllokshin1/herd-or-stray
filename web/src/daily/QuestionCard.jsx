// The question card: the prompt, the timer and the answer box, with "Did you
// mean ...?" and "Guess again". Used by the daily, Unlimited and friends.
import { useEffect, useRef, useState } from 'react'
import * as sfx from '../audio/sfx'
import Sticker from './Sticker'
import { useSettings } from '../settings/settings'

const LABELS = {
  herd: { name: 'Herd' },
  stray: { name: 'Stray' },
}

const RETRY = {
  too_broad: 'Too broad! Be more specific.',
  not_listed: 'Guess again',
  empty: 'Type an answer first.',
}

export function LabelBadge({ label }) {
  return <span className={`label-badge label-badge--${label}`}>{LABELS[label].name}</span>
}

// The two sides of a card: which one this is, and the one thing to do on it
const SIDES = {
  herd: { sticker: 'sheep', goal: <>Say what <b>MOST</b> people say</> },
  stray: { sticker: 'wolf', goal: <>Say what almost <b>NOBODY</b> says</> },
}

export function SideBanner({ label }) {
  return (
    <p className={`side-banner side-banner--${label}`}>
      <Sticker name={SIDES[label].sticker} />
      <span className="side-banner__name">{LABELS[label].name}</span>
      <span className="side-banner__goal">{SIDES[label].goal}</span>
    </p>
  )
}

/** The helper word: the most obvious answer, given away in brackets for no points. Can be turned off in Settings. */
export function Example({ name }) {
  const { helperWords } = useSettings()
  if (!name || !helperWords) return null
  return (
    <p className="daily-card__example">
      <b>({name})</b> <small>free answer, 0 points</small>
    </p>
  )
}

export function Timer({ remainingMs, limitMs, onDone }) {
  const [left, setLeft] = useState(remainingMs)
  const done = useRef(onDone)
  useEffect(() => {
    done.current = onDone
  })
  useEffect(() => {
    const end = performance.now() + remainingMs
    const id = setInterval(() => {
      const l = Math.max(0, end - performance.now())
      setLeft(l)
      if (l === 0) {
        clearInterval(id)
        done.current()
      }
    }, 100)
    return () => clearInterval(id)
  }, [remainingMs])
  const frac = left / limitMs
  const seconds = Math.ceil(left / 1000)
  // the last 5 seconds tick
  useEffect(() => {
    if (seconds > 0 && seconds <= 5) sfx.clock(seconds)
  }, [seconds])
  // the solid ring empties clockwise from the top middle
  return (
    <div
      className={`timer${frac < 0.25 ? ' is-low' : ''}`}
      style={{ '--gone': `${((1 - frac) * 100).toFixed(2)}%` }}
      role="timer"
      aria-label={`${seconds} seconds left`}
    >
      <span className="timer__text">{seconds}</span>
    </div>
  )
}

export const RIGHT_HOLD_MS = 750
export const COOLDOWN_MS = 1000 // the answer box is grayed out this long when a question opens

// a quick side-to-side shake for a guess that didn't count
function shake(el) {
  if (!el?.animate || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
  el.animate(
    [
      { transform: 'translateX(0)' },
      { transform: 'translateX(-6px)' },
      { transform: 'translateX(5px)' },
      { transform: 'translateX(-3px)' },
      { transform: 'translateX(2px)' },
      { transform: 'translateX(0)' },
    ],
    { duration: 300, easing: 'steps(6)' },
  )
}

// `of`: how many questions in the round; `meta` replaces the line above the
// prompt; `side`: colour the card as its Herd or Stray side
export function Question({ q, limitMs, onLocked, api, of = 5, meta, onText, side }) {
  const [text, setText] = useState('')
  // (friends mode's survival round shows what you type, live)
  const onTextRef = useRef(onText)
  onTextRef.current = onText
  useEffect(() => {
    onTextRef.current?.(text)
  }, [text])
  const [message, setMessage] = useState('')
  const [tries, setTries] = useState(0) // bumps on every wrong guess so the message pops again
  // "Did you mean ...?": { name, from } where from is what the player had typed
  const [suggestion, setSuggestion] = useState(null)
  const [busy, setBusy] = useState(false)
  const [timeUp, setTimeUp] = useState(false)
  // how the answer box looks: checking (waiting on the server), right (it
  // counted: shown for a moment before the result), wrong, maybe (Did you mean)
  const [verdict, setVerdict] = useState(null)
  const [got, setGot] = useState(null) // { name, points }: the answer it counted as (friends find out the points later)
  const done = useRef(false)
  const input = useRef(null)
  // a short cooldown before you can answer: the box is grayed out, then it's yours
  const [ready, setReady] = useState(false)

  useEffect(() => {
    const id = setTimeout(() => setReady(true), COOLDOWN_MS)
    return () => clearTimeout(id)
  }, [])
  useEffect(() => {
    if (ready) input.current?.focus()
  }, [ready])

  const submit = async (e) => {
    e.preventDefault()
    if (!ready || busy || timeUp || done.current) return
    // first Enter on a suggestion puts it in the box; the next one sends it
    if (suggestion && text === suggestion.from) {
      takeSuggestion()
      return
    }
    setBusy(true)
    setVerdict('checking')
    try {
      const r = await api.answer(q.position, text)
      if (r.status === 'locked') {
        done.current = true
        if (r.timedOut) {
          sfx.timeUp()
          return onLocked()
        }
        sfx.lockIn()
        // it counts: a beat of green before the card moves on
        setVerdict('right')
        setGot({ name: r.answer ?? text, points: r.points })
        setMessage('')
        setSuggestion(null)
        setTimeout(onLocked, RIGHT_HOLD_MS)
      } else if (r.status === 'suggest') {
        setVerdict('maybe')
        sfx.maybe()
        setSuggestion({ name: r.suggestion, from: text })
        setMessage('')
        setTries((n) => n + 1)
      } else {
        setVerdict('wrong')
        sfx.wrong()
        shake(input.current)
        setSuggestion(null)
        setMessage(r.why || RETRY[r.reason] || 'Guess again')
        setTries((n) => n + 1)
        setText('')
        input.current?.focus()
      }
    } catch (err) {
      setVerdict(null)
      setMessage(err.message)
    } finally {
      setBusy(false)
    }
  }

  const takeSuggestion = () => {
    setText(suggestion.name)
    setSuggestion(null)
    setVerdict(null)
    setMessage('')
    input.current?.focus()
  }

  // the server scores a question 0 once its time (plus a little slack) is up
  const handleTimeUp = () => {
    if (done.current) return // already answered: the result is on its way
    done.current = true
    setTimeUp(true)
    sfx.timeUp()
    setTimeout(onLocked, 2200)
  }

  return (
    <section className={`daily-card${verdict === 'right' ? ' daily-card--flash' : ''}${side ? ` daily-card--${side}` : ''}`}>
      {meta ?? (
        <p className="daily-card__meta">
          Question {q.number} of {of} <LabelBadge label={q.label} />
        </p>
      )}
      <h2 className="daily-card__prompt">{q.prompt}</h2>
      <Example name={q.example} />
      <form className={`answer-form${verdict ? ` answer-form--${verdict}` : ''}${ready ? '' : ' answer-form--cooling'}`} onSubmit={submit}>
        <Timer remainingMs={q.remainingMs} limitMs={limitMs} onDone={handleTimeUp} />
        <input
          ref={input}
          type="text"
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            if (suggestion) setSuggestion(null) // they're typing something else
            if (verdict === 'wrong' || verdict === 'maybe') setVerdict(null)
          }}
          placeholder="Type here"
          maxLength={60}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          enterKeyHint="send"
          readOnly={verdict === 'right'}
          disabled={timeUp || !ready}
        />
        <button type="submit" disabled={!ready || busy || timeUp || verdict === 'right'}>
          {busy ? '...' : 'Go'}
        </button>
      </form>
      <p className="daily-card__message" aria-live="polite">
        {!timeUp && suggestion && (
          <span key={`s${tries}`} className="daily-card__pop daily-card__suggest">
            Did you mean →{' '}
            <button type="button" className="suggestion" onClick={takeSuggestion}>
              {suggestion.name}
            </button>
            ?
          </span>
        )}
        {verdict === 'right' && (
          <span className="daily-card__pop daily-card__got">
            {got.name} {got.points != null && <b>+{got.points}</b>}
          </span>
        )}
        {(timeUp || (message && !suggestion)) && (
          <span key={timeUp ? 'time' : tries} className="daily-card__pop">
            {timeUp ? "Time's up!" : message}
          </span>
        )}
      </p>
    </section>
  )
}
