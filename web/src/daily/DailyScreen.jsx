import { useCallback, useEffect, useRef, useState } from 'react'
import { setPastureGame } from '../scene/gameStore'
import { NIGHT_CHOICES, TIME_CHOICES, getSettings, nightsLabel, updateSettings, useSettings } from '../settings/settings'
import { Choice } from '../settings/SettingsScreen'
import { SLIDES } from '../tutorial/slides'
import { dailyApi, unlimitedApi } from './api'
import { sceneFor } from './progress'
import { badgeFor, maxOf, nightName, rankFor, shareText, titleFor } from './titles'
import Sticker from './Sticker'
import './DailyScreen.css'

const LABELS = {
  herd: { name: 'Herd' },
  stray: { name: 'Stray' },
}

const RETRY = {
  too_broad: 'Too broad! Be more specific.',
  not_listed: 'Guess again',
  empty: 'Type an answer first.',
}

// ---- unlimited games: several nights (rounds) in a row ----------------------
// { nights (0 = endless), night, round, past: [{ total, eaten }] }, kept in
// memory only, so every time the game loads Unlimited starts from night 1.
let currentGame = null
localStorage.removeItem('unlimitedGame') // left over from when games were saved
const loadGame = () => currentGame
function saveGame(game) {
  currentGame = game
  return game
}

// the tutorial's words for a part of the game, so the two never disagree
const introText = (part) => SLIDES.find((s) => s.intro === part)?.text.replace(/\n\n/g, ' ') ?? ''

// 3, 2, 1 before a round starts, then go()
function Countdown({ go }) {
  const [n, setN] = useState(3)
  const goRef = useRef(go)
  useEffect(() => {
    if (n === 0) {
      goRef.current()
      return
    }
    const t = setTimeout(() => setN(n - 1), 1000)
    return () => clearTimeout(t)
  }, [n])
  return (
    <section className="daily-card countdown" aria-live="assertive">
      <p className="daily-card__meta">Get ready...</p>
      <span key={n} className="countdown__number">
        {n || 'Go!'}
      </span>
    </section>
  )
}

const pct = (share) => (share == null ? '' : `${share < 0.01 ? '<1' : Math.round(share * 100)}%`)

function LabelBadge({ label }) {
  return <span className={`label-badge label-badge--${label}`}>{LABELS[label].name}</span>
}

function Timer({ remainingMs, limitMs, onDone }) {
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

const RIGHT_HOLD_MS = 750
const COOLDOWN_MS = 1000 // the answer box is grayed out this long when a question opens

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

function Question({ q, limitMs, onLocked, api }) {
  const [text, setText] = useState('')
  const [message, setMessage] = useState('')
  const [tries, setTries] = useState(0) // bumps on every wrong guess so the message pops again
  // "Did you mean ...?": { name, from } where from is what the player had typed
  const [suggestion, setSuggestion] = useState(null)
  const [busy, setBusy] = useState(false)
  const [timeUp, setTimeUp] = useState(false)
  // how the answer box looks: checking (waiting on the server), right (it
  // counted: shown for a moment before the result), wrong, maybe (Did you mean)
  const [verdict, setVerdict] = useState(null)
  const [got, setGot] = useState('') // the answer it counted as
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
        if (r.timedOut) return onLocked()
        // it counts: a beat of green before the result card
        setVerdict('right')
        setGot(r.answer ?? text)
        setMessage('')
        setSuggestion(null)
        setTimeout(onLocked, RIGHT_HOLD_MS)
      } else if (r.status === 'suggest') {
        setVerdict('maybe')
        setSuggestion({ name: r.suggestion, from: text })
        setMessage('')
        setTries((n) => n + 1)
      } else {
        setVerdict('wrong')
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
    setTimeout(onLocked, 2200)
  }

  return (
    <section className={`daily-card${verdict === 'right' ? ' daily-card--flash' : ''}`}>
      <p className="daily-card__meta">
        Question {q.number} of 5 <LabelBadge label={q.label} />
      </p>
      <h2 className="daily-card__prompt">{q.prompt}</h2>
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
          placeholder="Your answer"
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
          <span className="daily-card__pop daily-card__got">{got}</span>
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

function Ready({ q, onOpen }) {
  return (
    <section className="daily-card">
      <p className="daily-card__meta">
        Question {q.number} of 5 <LabelBadge label={q.label} />
      </p>
      <button type="button" className="big-button" onClick={onOpen}>
        Show question
      </button>
    </section>
  )
}

// A score that counts up fast from 0; a higher
// score takes a little longer to climb. The title stamps in once it lands.
// Out of 100 it reads as a percent, otherwise as value/max.
function ScoreMeter({ value, max = 100, title, sticker, best, big = false }) {
  const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  const [counted, setShown] = useState(0)
  const shown = still ? value : counted
  useEffect(() => {
    if (still) return
    const ms = 300 + (value / max) * 900
    let start = null
    let id = requestAnimationFrame(function tick(now) {
      start ??= now
      const t = Math.min(1, (now - start) / ms)
      setShown(Math.round(value * (1 - (1 - t) ** 3)))
      if (t < 1) id = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(id)
  }, [value, max, still])
  const landed = shown === value
  return (
    <div className={`score-meter${big ? ' score-meter--big' : ''}${landed && best ? ' score-meter--best' : ''}`}>
      <p className="score-meter__number">
        {shown}
        {max === 100 ? '%' : <span>/{max}</span>}
      </p>
      <p className={`score-meter__title${landed ? ' score-meter__title--in' : ''}`}>
        {sticker && <Sticker name={sticker} />}
        {title}
      </p>
    </div>
  )
}

// Copy the emoji score, or send it with the phone's share sheet
function ShareButtons({ text }) {
  const [said, setSaid] = useState('')
  const flash = (msg) => {
    setSaid(msg)
    setTimeout(() => setSaid(''), 1800)
  }
  const copy = async () => {
    flash((await copyText(text())) ? 'Copied!' : "Couldn't copy")
  }
  const share = async () => {
    const t = text()
    if (navigator.share) {
      try {
        await navigator.share({ text: t })
      } catch (err) {
        if (err?.name !== 'AbortError') flash((await copyText(t)) ? 'Copied instead!' : "Couldn't share")
      }
    } else flash((await copyText(t)) ? 'No share here, so it was copied!' : "Couldn't share")
  }
  return (
    <>
      <button type="button" onClick={copy}>
        Copy score
      </button>
      <button type="button" onClick={share}>
        Share score
      </button>
      <span className="share-said" aria-live="polite">
        {said && <span className="daily-card__pop">{said}</span>}
      </span>
    </>
  )
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    // older browsers, or a page not on https
    const area = document.createElement('textarea')
    area.value = text
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.select()
    const ok = document.execCommand('copy')
    area.remove()
    return ok
  }
}

const NEXT_AFTER_S = 10 // the result stays up this long, then the game moves on by itself

function Result({ q, effect, onNext, last }) {
  const [left, setLeft] = useState(NEXT_AFTER_S)
  const moved = useRef(false)
  const next = useCallback(() => {
    if (moved.current) return
    moved.current = true
    onNext()
  }, [onNext])
  useEffect(() => {
    if (left <= 0) {
      next()
      return
    }
    const t = setTimeout(() => setLeft(left - 1), 1000)
    return () => clearTimeout(t)
  }, [left, next])
  let story = 'Time ran out. You stood still: nothing happened.'
  if (effect?.sheep) story = `${effect.sheep} sheep joined your flock!`
  else if (effect && q.label === 'stray') {
    story =
      effect.wolf >= 0.999
        ? 'You strayed and the costume fell off. You are all wolf!'
        : `You strayed from the flock and unzipped your costume: ${Math.round(effect.wolf * 100)}% wolf.`
  }
  const title = titleFor(q)
  return (
    <section className="daily-card daily-card--compact daily-card--enter">
      <p className="daily-card__meta">
        Question {q.number} of 5 <LabelBadge label={q.label} />
      </p>
      {!q.timedOut && (
        <p className="daily-card__answer">
          <strong>{q.answer}</strong>: {pct(q.share)} of people said it
        </p>
      )}
      <ScoreMeter value={q.points ?? 0} title={title} sticker={badgeFor(q).sticker} best={q.points >= 90} />
      <p className="daily-card__outcome">{story}</p>
      <button type="button" className="big-button" onClick={next}>
        {last ? 'Feeding time' : 'Next question'} <span className="next-in">{Math.max(left, 0)}</span>
      </button>
    </section>
  )
}

// The end of the night: which night, how many sheep the wolf ate, the wolf you
// turned out to be, your stats (hidden until you reveal them), and what next.
function Summary({ daily, scene, onBack, game, onNextNight, onNewGame }) {
  const [reveal, setReveal] = useState(false)
  const { herd, eaten } = scene.target
  const more = game && (game.nights === 0 || game.night < game.nights)
  return (
    <section className="daily-card daily-card--compact daily-card--enter">
      <p className="daily-card__meta">{nightName({ daily, game })}</p>
      <p className="final__eaten">
        Eaten {eaten} of {herd}
      </p>
      <p className="final__title score-meter__title--in">{rankFor(daily)}</p>
      <button type="button" onClick={() => setReveal((v) => !v)} aria-expanded={reveal}>
        {reveal ? 'Hide stats' : 'Reveal stats'}
      </button>
      {reveal && (
        <div className="final__stats daily-card__pop">
          <p className="final__total">
            {daily.total}
            <small>/{maxOf(daily)}</small>
          </p>
          <ol className="summary">
            {[...daily.questions]
              .sort((a, b) => a.number - b.number)
              .map((x) => (
                <li key={x.position}>
                  <LabelBadge label={x.label} />
                  <span className="summary__prompt">{x.prompt}</span>
                  <span className="summary__answer">
                    {x.timedOut ? (
                      'Time ran out'
                    ) : (
                      <>
                        <strong>{x.answer}</strong>: {pct(x.share)} said the same
                      </>
                    )}
                  </span>
                  {x.timedOut ? (
                    <span className="summary__points timer timer--done" aria-label="Time ran out: 0" style={{ '--gone': '100%' }}>
                      <span className="timer__text">0</span>
                    </span>
                  ) : (
                    <span className="summary__points">
                      {x.points ?? 0}
                      <small>/100</small>
                    </span>
                  )}
                </li>
              ))}
          </ol>
        </div>
      )}
      <div className="final__buttons">
        {/* the daily is once a day: no new game, just back to the pasture */}
        {game && (
          <button type="button" onClick={more ? onNextNight : onNewGame}>
            {more ? 'Next night' : 'New game'}
          </button>
        )}
        <button type="button" className={game ? undefined : 'final__wide'} onClick={onBack}>
          Back to pasture
        </button>
        <ShareButtons text={() => shareText({ daily, scene, game })} />
      </div>
    </section>
  )
}

// Unlimited's start card: nights and time on the left, a big Start on the right.
function UnlimitedSetup({ onStart }) {
  const s = useSettings()
  return (
    <section className="daily-card unlimited-setup">
      <h2>New game</h2>
      <div className="unlimited-setup__row">
        <div className="unlimited-setup__options">
          <Choice
            label="Nights"
            options={NIGHT_CHOICES}
            value={s.nights}
            onChange={(nights) => updateSettings({ nights })}
            format={(n) => (n === 0 ? '∞' : n)}
          />
          <Choice label="Seconds per question" options={TIME_CHOICES} value={s.timeSeconds} onChange={(timeSeconds) => updateSettings({ timeSeconds })} />
        </div>
        <button type="button" className="unlimited-setup__start" onClick={onStart}>
          Start
        </button>
      </div>
      <p className="daily-card__small">
        {s.nights === 0 ? 'Night after night until you stop' : nightsLabel(s.nights)} of 5 random questions. These don't
        count toward the daily.
      </p>
    </section>
  )
}

export default function DailyScreen({ name, onBack, mode = 'daily' }) {
  const unlimited = mode === 'unlimited'
  const api = unlimited ? unlimitedApi : dailyApi
  const [daily, setDaily] = useState(null)
  const [error, setError] = useState('')
  const [showing, setShowing] = useState(null) // the locked question whose result is on screen
  const [game, setGame] = useState(() => (unlimited ? loadGame() : null))
  const [countdown, setCountdown] = useState(null) // what to run after 3, 2, 1

  const refresh = useCallback(async (action) => {
    try {
      setError('')
      setDaily(await (action ?? api.get)())
    } catch (err) {
      setError(err.message)
    }
  }, [api])

  useEffect(() => {
    let live = true
    api.get().then(
      // coming back to a finished unlimited round: show its summary again (with
      // "Next night", or "New game" after the last night). Only a round that
      // belongs to no game shows the start card.
      (d) => {
        if (!live) return
        const g = loadGame()
        setDaily(unlimited && d.done && g?.round !== d.round ? { ...d, started: false } : d)
      },
      (err) => live && setError(err.message),
    )
    return () => {
      live = false
    }
  }, [api, unlimited])

  // unlimited: night 1 of a new game, or the next night of this one
  const startNight = (eaten) => {
    const s = getSettings()
    const next =
      eaten === undefined || !game
        ? { nights: s.nights, night: 1, past: [] }
        : { ...game, night: game.night + 1, past: [...game.past, { total: daily.total, eaten }] }
    setCountdown(() => () =>
      refresh(async () => {
        const d = await api.start(s.timeSeconds * 1000)
        setGame(saveGame({ ...next, round: d.round }))
        return openFirst(d)
      }),
    )
  }
  const startDaily = () => setCountdown(() => () => refresh(async () => openFirst(await api.start(name))))
  // after the countdown the first question is already on screen
  const openFirst = (d) => {
    const first = d.questions.find((x) => x.state === 'new')
    return first ? api.open(first.position) : d
  }

  // the answered question's result, once the server's score for it is in (until
  // then its card stays up, flashing green)
  const result = daily?.questions.find((x) => x.position === showing && x.state === 'locked')
  const current = daily?.questions.find((x) => x.state !== 'locked')
  const atSummary = !!daily?.started && !result && !current
  const scene = daily?.started ? sceneFor(daily, { feast: atSummary }) : null
  // a new round starts the meadow over
  const sceneKey = scene ? JSON.stringify({ ...scene.target, key: daily.round ?? daily.day }) : ''

  // the meadow behind acts out the answers so far (and the feast at the end)
  useEffect(() => {
    // no game going (e.g. back on Unlimited's start card): the meadow goes back to normal
    setPastureGame(sceneKey ? JSON.parse(sceneKey) : { active: false })
  }, [sceneKey])
  useEffect(() => () => setPastureGame({ active: false }), [])

  let body
  if (countdown) {
    body = (
      <Countdown
        go={async () => {
          await countdown() // "Go!" stays up until the first question is here
          setCountdown(null)
        }}
      />
    )
  } else if (error) {
    body = (
      <section className="daily-card">
        <p>{error}</p>
        <button type="button" className="big-button" onClick={() => refresh()}>
          Try again
        </button>
      </section>
    )
  } else if (!daily) {
    body = <p className="panel-text">Rounding up the questions...</p>
  } else if (!daily.started && unlimited) {
    body = <UnlimitedSetup onStart={() => startNight()} />
  } else if (!daily.started) {
    body = (
      <section className="daily-card">
        <h2>Today's daily</h2>
        <p>5 questions. You get {daily.timeLimitMs / 1000} seconds for each.</p>
        <p>
          <LabelBadge label="herd" /> {introText('herd')}
        </p>
        <p>
          <LabelBadge label="stray" /> {introText('stray')}
        </p>
        <p>{introText('feast')}</p>
        <button type="button" className="big-button" onClick={startDaily}>
          Start
        </button>
      </section>
    )
  } else {
    if (result) {
      // straight into the next question (its timer starts now)
      const next = async () => {
        if (current?.state === 'new') await refresh(() => api.open(current.position))
        setShowing(null)
      }
      body = <Result key={result.position} q={result} effect={scene.effects[result.position]} onNext={next} last={!current} />
    } else if (!current) {
      body = (
        <Summary
          daily={daily}
          scene={scene}
          onBack={onBack}
          game={unlimited ? (game?.round === daily.round ? game : { nights: 1, night: 1, past: [] }) : null}
          onNextNight={() => startNight(scene.target.eaten)}
          // back to the start card, to pick nights and time again
          onNewGame={() => {
            setGame(saveGame(null))
            setDaily((d) => ({ ...d, started: false }))
          }}
        />
      )
    } else if (current.state === 'open') {
      body = (
        <Question
          key={current.position}
          q={current}
          limitMs={daily.timeLimitMs}
          api={api}
          onLocked={() => {
            setShowing(current.position)
            refresh()
          }}
        />
      )
    } else {
      body = <Ready q={current} onOpen={() => refresh(() => api.open(current.position))} />
    }
  }

  return (
    <main className="screen daily">
      <div className="daily__top">
        {/* Unlimited can be left any time (the round is kept until the game is
            reloaded); the daily is left from its final card */}
        {unlimited && (
          <button type="button" onClick={onBack}>
            Back
          </button>
        )}
        <h1 className="daily__title">{unlimited ? 'Unlimited' : 'Daily'}</h1>
      </div>
      {body}
    </main>
  )
}
