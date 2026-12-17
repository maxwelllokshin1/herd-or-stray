import { useCallback, useEffect, useRef, useState } from 'react'
import { setPastureGame } from '../scene/gameStore'
import { getDaily, openQuestion, sendAnswer, startDaily } from './api'
import { sceneFor } from './progress'
import './DailyScreen.css'

const LABELS = {
  herd: { name: 'Herd', hint: 'Give the answer most people would.' },
  stray: { name: 'Stray', hint: 'Give an answer few people would (it must be on the list). Rare answers unzip your sheep costume.' },
}

const RETRY = {
  too_broad: 'Too broad! Be more specific.',
  not_listed: "That's not on the list. Try another!",
  empty: 'Type an answer first.',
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
  return (
    <div className="timer" role="timer" aria-label={`${Math.ceil(left / 1000)} seconds left`}>
      {/* stepped width, so the bar ticks down in chunky pixel steps */}
      <div className={`timer__bar${frac < 0.25 ? ' is-low' : ''}`} style={{ width: `${Math.ceil(frac * 20) * 5}%` }} />
      <span className="timer__text">{Math.ceil(left / 1000)}</span>
    </div>
  )
}

function Question({ q, limitMs, onLocked }) {
  const [text, setText] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [timeUp, setTimeUp] = useState(false)
  const input = useRef(null)

  useEffect(() => input.current?.focus(), [])

  const submit = async (e) => {
    e.preventDefault()
    if (busy || timeUp) return
    setBusy(true)
    try {
      const r = await sendAnswer(q.position, text)
      if (r.status === 'locked') onLocked()
      else {
        setMessage(RETRY[r.reason] ?? 'Try again!')
        setText('')
        input.current?.focus()
      }
    } catch (err) {
      setMessage(err.message)
    } finally {
      setBusy(false)
    }
  }

  // the server scores a question 0 once its time (plus a little slack) is up
  const handleTimeUp = () => {
    setTimeUp(true)
    setTimeout(onLocked, 2200)
  }

  return (
    <section className="daily-card">
      <p className="daily-card__meta">
        Question {q.number} of 5 <LabelBadge label={q.label} />
      </p>
      <h2 className="daily-card__prompt">{q.prompt}</h2>
      <Timer remainingMs={q.remainingMs} limitMs={limitMs} onDone={handleTimeUp} />
      <form className="answer-form" onSubmit={submit}>
        <input
          ref={input}
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Your answer"
          maxLength={60}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          enterKeyHint="send"
          disabled={timeUp}
        />
        <button type="submit" disabled={busy || timeUp}>
          Go
        </button>
      </form>
      <p className="daily-card__message" aria-live="polite">
        {timeUp ? "Time's up!" : message}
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
      <p className="daily-card__hint">{LABELS[q.label].hint}</p>
      <button type="button" className="big-button" onClick={onOpen}>
        Show question
      </button>
    </section>
  )
}

function Result({ q, effect, onNext, last }) {
  let story = 'Time ran out. You stood still: nothing happened.'
  if (effect?.sheep) story = `${effect.sheep} sheep joined your flock!`
  else if (effect && q.label === 'stray') {
    story =
      effect.wolf >= 0.999
        ? 'You strayed and the costume fell off. You are all wolf!'
        : `You strayed from the flock and unzipped your costume: ${Math.round(effect.wolf * 100)}% wolf.`
  }
  return (
    <section className="daily-card daily-card--compact">
      <p className="daily-card__meta">
        Question {q.number} of 5 <LabelBadge label={q.label} />
      </p>
      {!q.timedOut && (
        <p>
          <strong>{q.answer}</strong>: {pct(q.share)} of people said it
        </p>
      )}
      <p className="daily-card__outcome">{story}</p>
      <p className="points">+{q.points}</p>
      <button type="button" className="big-button" onClick={onNext}>
        {last ? 'Feeding time' : 'Next question'}
      </button>
    </section>
  )
}

function Summary({ daily, scene, onBack }) {
  const [showAnswers, setShowAnswers] = useState(false)
  const { herd, wolf, eaten } = scene.target
  const verdict =
    eaten === 0
      ? wolf === 0
        ? 'No wolf showed through, so you stayed a sheep. Nobody got eaten.'
        : 'Not enough wolf showed through to catch anything.'
      : `The wolf ate ${eaten} of ${herd} sheep${eaten >= 8 ? ' and is very, very full' : ''}!`
  return (
    <section className="daily-card daily-card--compact">
      <p className="daily-card__meta">Daily {daily.day}{daily.preview ? ' (preview)' : ''}</p>
      <p className="total">
        {daily.total}
        <span>/{daily.maxTotal}</span>
      </p>
      <p className="tally">
        <span>Flock: {herd}</span>
        <span>Wolf: {Math.round(wolf * 100)}%</span>
        <span>Eaten: {eaten}</span>
      </p>
      <p className="daily-card__outcome">{verdict}</p>
      <button type="button" onClick={() => setShowAnswers((v) => !v)}>
        {showAnswers ? 'Hide answers' : 'See answers'}
      </button>
      {showAnswers && (
      <ol className="summary">
        {daily.questions.map((x) => (
          <li key={x.position}>
            <LabelBadge label={x.label} />
            <span className="summary__prompt">{x.prompt}</span>
            <span className="summary__answer">{x.timedOut ? 'Time ran out' : `${x.answer} (${pct(x.share)})`}</span>
            <span className="summary__points">{x.points}</span>
          </li>
        ))}
      </ol>
      )}
      <p className="daily-card__small">New questions every day at midnight Eastern.</p>
      <button type="button" className="big-button" onClick={onBack}>
        Back to the pasture
      </button>
    </section>
  )
}

export default function DailyScreen({ name, onBack }) {
  const [daily, setDaily] = useState(null)
  const [error, setError] = useState('')
  const [showing, setShowing] = useState(null) // the locked question whose result is on screen

  const refresh = useCallback(async (action) => {
    try {
      setError('')
      setDaily(await (action ?? getDaily)())
    } catch (err) {
      setError(err.message)
    }
  }, [])

  useEffect(() => {
    let live = true
    getDaily().then(
      (d) => live && setDaily(d),
      (err) => live && setError(err.message),
    )
    return () => {
      live = false
    }
  }, [])

  const result = daily?.questions.find((x) => x.position === showing)
  const current = daily?.questions.find((x) => x.state !== 'locked')
  const atSummary = !!daily?.started && !result && !current
  const scene = daily?.started ? sceneFor(daily, { feast: atSummary }) : null
  const sceneKey = scene ? JSON.stringify(scene.target) : ''

  // the meadow behind acts out the answers so far (and the feast at the end)
  useEffect(() => {
    if (sceneKey) setPastureGame(JSON.parse(sceneKey))
  }, [sceneKey])
  useEffect(() => () => setPastureGame({ active: false }), [])

  let body
  if (error) {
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
  } else if (!daily.started) {
    body = (
      <section className="daily-card">
        <h2>Today's daily</h2>
        <p>5 questions. You get {daily.timeLimitMs / 1000} seconds for each.</p>
        <p>You're a wolf hiding in a sheep costume.</p>
        <p>
          <LabelBadge label="herd" /> Give the answer most people would. Popular answers bring more sheep to your flock.
        </p>
        <p>
          <LabelBadge label="stray" /> Give a rare answer that's still on the list. Rare answers unzip your costume.
        </p>
        <p>At the end the wolf eats: more sheep and more wolf make a fatter wolf.</p>
        <p>Too broad or not on the list? Try again while time is left.</p>
        <button type="button" className="big-button" onClick={() => refresh(() => startDaily(name))}>
          Start
        </button>
      </section>
    )
  } else {
    if (result) {
      const next = () => setShowing(null)
      body = <Result q={result} effect={scene.effects[result.position]} onNext={next} last={!current} />
    } else if (!current) {
      body = <Summary daily={daily} scene={scene} onBack={onBack} />
    } else if (current.state === 'open') {
      body = (
        <Question
          key={current.position}
          q={current}
          limitMs={daily.timeLimitMs}
          onLocked={() => {
            setShowing(current.position)
            refresh()
          }}
        />
      )
    } else {
      body = <Ready q={current} onOpen={() => refresh(() => openQuestion(current.position))} />
    }
  }

  return (
    <main className="screen daily">
      <div className="daily__top">
        <button type="button" onClick={onBack}>
          Back
        </button>
        <h1 className="daily__title">Daily</h1>
      </div>
      {body}
    </main>
  )
}
