import { useCallback, useEffect, useRef, useState } from 'react'
import { setPastureGame } from '../scene/gameStore'
import { NIGHT_CHOICES, TIME_CHOICES, getSettings, nightsLabel, updateSettings, useSettings } from '../settings/settings'
import { Choice } from '../settings/SettingsScreen'
import { dailyApi, unlimitedApi } from './api'
import { bestBefore, recordDaily, recordNight } from './best'
import { nightStats, sceneFor, walkFor } from './progress'
import { LANDSCAPE_EVERY, biomeAt } from '../scene/biomes'
import { fadeOutMusic, resumeMusic } from '../audio/music'
import * as sfx from '../audio/sfx'
import { myDog } from '../scene/dogStore'
import { MAX_POINTS, badgeFor, flipName, maxOf, nightName, rankFor, shareText, titleFor, whyFor } from './titles'
import { dayAfter, themeOf, themeOn, untilNext } from './themes'
import ScoreMeter from './ScoreMeter'
import { NewSheep } from './MyFlock'
import Week from './Week'
import { collect } from './collection'
import PixelIcon from '../components/PixelIcon'
import { CardBack, Deck, Fan, FlipCard, Rules, StrayLine } from './Cards'
import { FLIP_MS, celebrate } from './moves'
import { LabelBadge, Question, SideBanner } from './QuestionCard'
import './DailyScreen.css'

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

// 3, 2, 1 on the back of the first card, then go()
function Countdown({ icon, go }) {
  const [n, setN] = useState(3)
  const goRef = useRef(go)
  useEffect(() => sfx.countdown(n), [n])
  useEffect(() => {
    if (n === 0) {
      goRef.current()
      return
    }
    const t = setTimeout(() => setN(n - 1), 1000)
    return () => clearTimeout(t)
  }, [n])
  return (
    <CardBack icon={icon} className="countdown" aria-live="assertive">
      <span key={n} className="countdown__number">
        {n || 'Go!'}
      </span>
    </CardBack>
  )
}

// Points so far. `gain`: just won, so it's added once its own count has landed.
function Total({ total, gain = 0 }) {
  const [added, setAdded] = useState(!gain)
  useEffect(() => {
    if (added) return
    const t = setTimeout(() => setAdded(true), 1300)
    return () => clearTimeout(t)
  }, [added])
  return (
    <span key={String(added)} className={`card-top__total${gain && added ? ' daily-card__pop' : ''}`}>
      {added ? total : total - gain} points
    </span>
  )
}

// Above every question: the deck, the points so far, and which side this is
function CardTop({ q, daily, gain, banner = true }) {
  return (
    <>
      <p className="daily-card__meta card-top">
        <Deck questions={daily.questions} active={q.card} />
        <Total total={daily.total ?? 0} gain={gain} />
      </p>
      {banner && <SideBanner label={q.label} />}
    </>
  )
}

// Only seen after leaving in the middle: the clock waits until you're ready
function Ready({ q, daily, onOpen }) {
  const flip = q.sides > 1 && q.label === 'stray'
  return (
    <section className={`daily-card daily-card--${q.label}`}>
      <CardTop q={q} daily={daily} />
      <button type="button" className={`big-button${flip ? ' flip-button' : ''}`} data-sound={flip ? 'none' : undefined} onClick={onOpen}>
        {flip ? 'Flip it!' : 'Show question'}
      </button>
    </section>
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

// Moves the game on by itself after `seconds` (or when next() is called): once.
function useAutoNext(seconds, onNext) {
  const [left, setLeft] = useState(seconds)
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
  return [Math.max(left, 0), next]
}

const FLIP_AFTER_S = 6
const NEXT_AFTER_S = 12

// The Herd side is answered: what it scored, then over it goes (tap the button,
// swipe the card, or wait)
function HerdResult({ q, daily, onFlip }) {
  const [left, flip] = useAutoNext(FLIP_AFTER_S, onFlip)
  return (
    <section className="daily-card daily-card--herd daily-card--enter">
      <CardTop q={q} daily={daily} gain={q.points} />
      <h2 className="daily-card__prompt">{q.prompt}</h2>
      {q.answer && <p className="daily-card__answer">{q.answer}</p>}
      <ScoreMeter
        value={q.points ?? 0}
        title={titleFor(q)}
        sticker={badgeFor(q).sticker}
        best={q.points >= MAX_POINTS}
        onLand={() => sfx.landed(q.points)}
      />
      <p className="daily-card__outcome">{whyFor(q)}</p>
      <button type="button" className="big-button flip-button" data-sound="none" onClick={flip}>
        Flip it! <span className="next-in">{left}</span>
      </button>
      <p className="daily-card__small">or swipe the card</p>
    </section>
  )
}

// The whole card is done: how far you strayed, both answers, and what others said
function CardResult({ q, daily, onNext, last }) {
  const [left, next] = useAutoNext(NEXT_AFTER_S, onNext)
  const sides = daily.questions.filter((x) => x.card === q.card)
  const peek = daily.peeks?.[q.card]
  const points = sides.reduce((s, x) => s + (x.points ?? 0), 0)
  const max = MAX_POINTS * sides.length
  const land = () => {
    sfx.landed(points / sides.length)
    if (points === max) celebrate()
  }
  return (
    <section className="daily-card daily-card--compact daily-card--enter">
      <CardTop q={q} daily={daily} gain={q.points} banner={false} />
      <h2 className="daily-card__prompt">{q.prompt}</h2>
      <ScoreMeter value={points} max={max} title={flipName(points, max)} best={points === max} onLand={land} />
      <StrayLine sides={sides} />
      <div className="card-sides">
        {sides.map((x) => (
          <div key={x.position} className={`card-side card-side--${x.label}`}>
            <LabelBadge label={x.label} />
            <span className="card-side__answer">{x.timedOut ? '...' : x.answer}</span>
            <span className="card-side__points">+{x.points ?? 0}</span>
            <small>{whyFor(x)}</small>
          </div>
        ))}
      </div>
      {peek && (
        <p className="card-peek">
          <span>Most said: {peek.top.join(', ')}</span>
          {peek.rare.length > 0 && <span>Rare finds: {peek.rare.join(', ')}</span>}
        </p>
      )}
      <button type="button" className="big-button" data-sound={last ? undefined : 'none'} onClick={next}>
        {last ? 'See your score' : 'Next card'} <span className="next-in">{left}</span>
      </button>
    </section>
  )
}

// Days in a row you've played, and when the next daily comes
function StreakLine({ streak, day }) {
  const [left, setLeft] = useState(() => untilNext())
  useEffect(() => {
    const id = setInterval(() => setLeft(untilNext()), 30_000)
    return () => clearInterval(id)
  }, [])
  const current = streak?.current ?? 0
  return (
    <p className="final__streak">
      {current > 0 && (
        <span className="final__streak-days">
          <PixelIcon name="turf" /> Turf fire lit {current} day{current === 1 ? '' : 's'}
          {streak.minded ? <small> ({myDog().name} minded it yesterday)</small> : streak.best > current && <small> (best {streak.best})</small>}
        </span>
      )}
      <span className="final__next">
        {themeOn(dayAfter(day)).name} in {left}
      </span>
    </p>
  )
}

// The end of the night: all the points added up, the wolf you turned out to be,
// your cards (hidden until you ask, so the feast stays in view), and what next.
function Summary({ daily, scene, onBack, onUnlimited, game, onNextNight, onNewGame, onEndWalk }) {
  const [reveal, setReveal] = useState(false)
  const { mode, end } = scene.target
  // Unlimited's walk only stops at the very end of the game
  const walking = mode === 'endless' && !end
  const more = game && !game.ended && (game.nights === 0 || game.night < game.nights)
  const theme = game ? null : themeOf(daily.theme)
  const max = maxOf(daily)
  const cards = [...new Set(daily.questions.map((q) => q.card))].map((card) => daily.questions.filter((q) => q.card === card))
  const good = daily.total >= max * 0.7
  const solo = !!game || daily.mode === 'unlimited'
  const night = solo ? `unlimited:${daily.round}` : `daily:${daily.day}`
  // your best before this one, and any sheep this night won you (a preview counts for neither)
  const [before] = useState(() => (daily.preview ? null : solo ? recordNight(night, daily.total) : bestBefore(daily.day)))
  const [won] = useState(() => (daily.preview ? null : collect(night, { mode: solo ? 'unlimited' : 'daily', questions: daily.questions, total: daily.total, max, streak: daily.streak })))
  const record = before != null && daily.total / max > before
  const land = () => {
    sfx.finale(daily.total / max)
    if (good) celebrate()
  }
  return (
    <section className="daily-card daily-card--compact daily-card--enter">
      <p className="daily-card__meta">
        {game ? `Night ${game.night}${game.nights ? ` of ${game.nights}` : ''}` : nightName({ daily, game })}
        {theme && (
          <>
            <PixelIcon name={theme.icon} /> {theme.name}
          </>
        )}
      </p>
      <ScoreMeter value={daily.total} max={max} title={rankFor(daily)} best={good} big onLand={land} />
      {(record || daily.beat >= 20) && (
        <p className="final__brag">
          {record && <span className="final__record">New best!</span>}
          {daily.beat >= 20 && <span>You beat {daily.beat}% of today&apos;s players</span>}
        </p>
      )}
      <Deck questions={daily.questions} points />
      {!solo && !daily.preview && <Week day={daily.day} />}
      {!solo && <StreakLine streak={daily.streak} day={daily.day} />}
      {won && <NewSheep result={won} />}
      <button type="button" onClick={() => setReveal((v) => !v)} aria-expanded={reveal}>
        {reveal ? 'Hide your cards' : 'See your cards'}
      </button>
      {reveal && (
        <ol className="summary daily-card__pop">
          {cards.map((sides) => (
            <li key={sides[0].card}>
              <span className="summary__prompt">{sides[0].prompt}</span>
              {sides.map((x) => (
                <span key={x.position} className="summary__side">
                  <LabelBadge label={x.label} />
                  <span className="summary__answer">{x.timedOut ? 'Time ran out' : x.answer}</span>
                  <span className="summary__points">{x.points ?? 0}</span>
                </span>
              ))}
            </li>
          ))}
        </ol>
      )}
      <div className="final__buttons">
        {/* the daily is once a day: no new game, just back to the pasture */}
        {game && (
          <button type="button" onClick={more ? onNextNight : onNewGame}>
            {more ? 'Next night' : 'New game'}
          </button>
        )}
        {walking && (
          <button type="button" className="final__end-walk" onClick={onEndWalk}>
            End the walk
          </button>
        )}
        {!solo && !daily.preview && (
          <button type="button" className="final__wide final__more" onClick={onUnlimited}>
            Keep playing: Unlimited
          </button>
        )}
        <button type="button" className={game && !walking ? undefined : 'final__wide'} onClick={onBack}>
          Back to pasture
        </button>
        <ShareButtons text={() => shareText({ daily, game })} />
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
      <Rules />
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
        {s.nights === 0 ? 'Night after night until you stop' : nightsLabel(s.nights)} of 3 random cards. These don't count toward
        the daily.
      </p>
    </section>
  )
}

export default function DailyScreen({ name, onBack, onUnlimited, mode = 'daily' }) {
  const unlimited = mode === 'unlimited'
  const api = unlimited ? unlimitedApi : dailyApi
  const [daily, setDaily] = useState(null)
  const [error, setError] = useState('')
  const [showing, setShowing] = useState(null) // the locked question whose result is on screen
  const [game, setGame] = useState(() => (unlimited ? loadGame() : null))
  const [turn, setTurn] = useState(null) // how the card is moving (see FlipCard)
  const moving = useRef(false)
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
        ? { id: Date.now(), nights: s.nights, night: 1, past: [] }
        : { ...game, night: game.night + 1, past: [...game.past, { total: daily.total, ...nightStats(daily) }] }
    resumeMusic() // a new walk: the music comes back if the last one faded out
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
  // Moves the card off (out / toss), does `change` while it can't be seen, and
  // brings the next one on (in / deal). A question's clock starts in `change`,
  // so every side gets the same time.
  const moveCard = async (off, on, change, spin) => {
    if (moving.current) return
    moving.current = true
    setTurn({ kind: off, ...spin })
    await new Promise((done) => setTimeout(done, FLIP_MS))
    await change()
    setTurn(on && { kind: on, dir: spin?.dir })
    setTimeout(() => {
      moving.current = false
      setTurn(null)
    }, FLIP_MS)
  }
  // over to the Stray side (deg: how far a swipe has already turned it)
  const flipTo = (position, deg = 0) => {
    if (moving.current) return
    sfx.flip()
    moveCard(
      'out',
      'in',
      async () => {
        await refresh(() => api.open(position))
        setShowing(null)
      },
      { from: deg, dir: deg < 0 ? -1 : 1 },
    )
  }
  const atSummary = !!daily?.started && !result && !current
  // Unlimited's game (a round that belongs to none counts as a game of one night)
  const thisGame = unlimited && daily?.started ? (game?.round === daily.round ? game : { id: daily.round, round: daily.round, nights: 1, night: 1, past: [] }) : null
  // the walk ends after the last night, or when you end it
  const walkOver = !!thisGame && atSummary && (thisGame.ended || (thisGame.nights !== 0 && thisGame.night >= thisGame.nights))
  let scene = null
  if (daily?.started) {
    scene = sceneFor(daily, { feast: atSummary })
    if (thisGame) scene = { ...scene, target: walkFor(thisGame, daily, { end: walkOver, every: LANDSCAPE_EVERY }) }
  }
  // a new round (or a new Unlimited game) starts the meadow over
  const sceneKey = scene ? JSON.stringify({ ...scene.target, key: thisGame ? `walk-${thisGame.id}` : (daily.round ?? daily.day) }) : ''

  // a finished daily: keep its score on this phone (the title's best-daily card)
  const finished = !unlimited && daily?.started && daily.done && !daily.preview ? daily : null
  useEffect(() => {
    if (finished) recordDaily(finished.day, finished.total, finished.maxTotal)
  }, [finished])

  // the music (daily.mp3, chosen in App.jsx) fades out at the very end of an Unlimited walk
  const inGame = !!thisGame
  useEffect(() => {
    if (!unlimited) return
    if (walkOver) fadeOutMusic(4)
    else if (inGame) resumeMusic()
  }, [unlimited, walkOver, inGame])

  // a new landscape on the walk: say where you are
  const biome = scene?.target.mode === 'endless' && !walkOver ? scene.target.biome : null
  const [place, setPlace] = useState(null)
  const lastBiome = useRef(biome)
  useEffect(() => {
    if (biome == null || lastBiome.current === biome) {
      lastBiome.current = biome
      return
    }
    lastBiome.current = biome
    setPlace(biomeAt(biome))
    const t = setTimeout(() => setPlace(null), 4500)
    return () => clearTimeout(t)
  }, [biome])

  // the meadow behind acts out the answers so far (and the feast at the end)
  useEffect(() => {
    // no game going (e.g. back on Unlimited's start card): the meadow goes back to normal
    setPastureGame(sceneKey ? JSON.parse(sceneKey) : { active: false })
  }, [sceneKey])
  useEffect(() => () => setPastureGame({ active: false }), [])

  const theme = themeOf(daily?.theme)
  let body
  let swipe // a finger can turn the card over right now
  const icon = theme?.icon ?? 'shamrock'
  if (countdown) {
    body = (
      <Countdown
        icon={icon}
        go={() => {
          sfx.flip()
          moveCard('out', 'in', async () => {
            await countdown()
            setCountdown(null)
          })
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
        <Fan icon={icon} />
        <h2>{theme?.name ?? "Today's daily"}</h2>
        {theme && <p>{theme.about}</p>}
        <Rules />
        <p className="rules__note">
          {theme ? 'Same question on both sides.' : `${daily.questions.length} questions.`} {daily.timeLimitMs / 1000} seconds {theme ? 'a side.' : 'each.'}
        </p>
        <button type="button" className="big-button" onClick={startDaily}>
          Start
        </button>
      </section>
    )
  } else {
    if (result && current?.card === result.card) {
      swipe = (deg) => flipTo(current.position, deg)
      body = <HerdResult key={result.position} q={result} daily={daily} onFlip={() => flipTo(current.position)} />
    } else if (result) {
      // the card goes, and the next one is dealt (its timer starts then)
      const next = () => {
        if (current) sfx.deal()
        moveCard('toss', current && 'deal', async () => {
          if (current?.state === 'new') await refresh(() => api.open(current.position))
          setShowing(null)
        })
      }
      body = <CardResult key={result.position} q={result} daily={daily} onNext={next} last={!current} />
    } else if (!current) {
      body = (
        <Summary
          daily={daily}
          scene={scene}
          onBack={onBack}
          onUnlimited={onUnlimited}
          game={thisGame}
          onNextNight={() => startNight(0)}
          onEndWalk={() => setGame(saveGame({ ...thisGame, ended: true }))}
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
          side={current.label}
          meta={<CardTop q={current} daily={daily} />}
          api={api}
          onLocked={() => {
            setShowing(current.position)
            refresh()
          }}
        />
      )
    } else {
      const over = current.sides > 1 && current.label === 'stray'
      if (over) swipe = (deg) => flipTo(current.position, deg)
      body = <Ready q={current} daily={daily} onOpen={() => (over ? flipTo(current.position) : refresh(() => api.open(current.position)))} />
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
      {place && (
        <p className="walk-place" role="status">
          {place.name}
        </p>
      )}
      <FlipCard turn={turn} onSwipe={swipe}>
        {body}
      </FlipCard>
    </main>
  )
}
