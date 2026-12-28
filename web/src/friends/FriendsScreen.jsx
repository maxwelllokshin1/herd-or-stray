// Friends mode: a barn of 2 to 12 players on their own phones (see
// api/src/friends/barn.js for the rules). The screen follows the barn: it
// keeps a request open and redraws whenever anything changes.
//
//   join / lobby   code, nickname, sheep colour; the host picks the questions,
//                  timer and topics
//   each card      the daily's cards: dealt, then slapped over to its question.
//                  Everyone answers the Herd side, and their own card is slapped
//                  over to the Stray side as soon as they have (the meadow goes to
//                  night). Then one card of scores: what everyone said on both
//                  sides (tap an answer to like it) and the leaderboard. The last
//                  card is golden: double points
//   the wolf       between cards (by chance, and at least once a game): a few
//                  players get a Stray question; a common answer and the wolf
//                  drags them off. The others can each send their sheepdog to
//                  guard one: it halves what the wolf takes, and wins them 30
//   the end        awards, then the standings from last place up to the
//                  winner, one at a time; and play again with the same room
import { Fragment, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import * as sfx from '../audio/sfx'
import DogPicture from '../components/DogPicture'
import { setFarm } from '../scene/farmStore'
import { CardBack, Deck, FlipCard, StrayLine } from '../daily/Cards'
import Kennel from '../daily/Kennel'
import { LabelBadge, Question, SideBanner } from '../daily/QuestionCard'
import Folds from '../components/Folds'
import { FarmSoFar, NewSheep } from '../daily/MyFlock'
import ScoreMeter from '../daily/ScoreMeter'
import { collect, myFarm } from '../daily/collection'
import { FLIP_MS, SLAP_MS, celebrate, isStill, useCardMoves } from '../daily/moves'
import { MAX_POINTS, flipName } from '../daily/titles'
import Sticker from '../daily/Sticker'
import SkyView from './SkyView'
import Puff from './Puff'
import ScrollPicker from './ScrollPicker'
import RuleSticker from './RuleSticker'
import { adviceFor } from './verdict'
import { SHEEP_COLORS } from './puffs'
import { barnApi, cleanCode, rememberBarn, savedBarn } from './barnApi'
import '../daily/DailyScreen.css'
import './Friends.css'

const CARD_CHOICES = [3, 4, 6]
const TIME_CHOICES = [10, 15, 20, 30, 45, 60]
const WOLF_CHOICES = [10, 8, 6, 4, 2] // % chance the wolf comes after a card (barn.js)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// React runs effects twice in development: make sure that's still one barn
let creating = null

/** The barn, kept up to date (a long poll: each request waits for a change). */
function useBarn(code) {
  const [barn, setBarn] = useState(null)
  const [error, setError] = useState(null)
  const version = useRef(null)

  const accept = useCallback((v) => {
    if (v?.version == null) return
    if (version.current != null && v.version < version.current) return
    version.current = v.version
    setBarn({ ...v, receivedAt: performance.now() })
  }, [])

  useEffect(() => {
    if (!code) return
    let live = true
    const stop = new AbortController()
    version.current = null
    ;(async () => {
      while (live) {
        try {
          const v = await barnApi.get(code, version.current, stop.signal)
          if (!live) break
          accept(v)
          setError(null)
          if (v?.phase === 'closed') break // the room ended: nothing more to hear
        } catch (err) {
          if (!live) break
          if (err.status === 404) {
            setError({ gone: true, message: err.message })
            break
          }
          setError({ message: 'Lost the room for a moment. Reconnecting...' })
          await sleep(2000)
        }
      }
    })()
    return () => {
      live = false
      stop.abort()
    }
  }, [code, accept])

  return { barn, error, accept }
}

/** Seconds left in the barn's phase, ticking down. */
function useSecondsLeft(barn) {
  const endsAt = barn?.endsInMs == null ? null : barn.receivedAt + barn.endsInMs
  const [left, setLeft] = useState(null)
  useEffect(() => {
    if (endsAt == null) return
    const tick = () => setLeft(Math.max(0, Math.ceil((endsAt - performance.now()) / 1000)))
    const first = setTimeout(tick, 0)
    const id = setInterval(tick, 250)
    return () => {
      clearTimeout(first)
      clearInterval(id)
    }
  }, [endsAt])
  return endsAt == null ? null : left
}

const nameOf = (barn, seat) => (seat === barn.you ? 'You' : (barn.players.find((p) => p.seat === seat)?.name ?? 'Someone'))
const dogOf = (barn, seat) => barn.players.find((p) => p.seat === seat)?.dog
const colorOf = (barn, seat) => barn.players.find((p) => p.seat === seat)?.color ?? 'white'
// your sheep and a friend's, for the rule sticker
const pairOf = (barn) => [colorOf(barn, barn.you), barn.players.find((p) => p.seat !== barn.you)?.color ?? 'cream']

const RULES = {
  herd: { title: 'Herd!', goal: <>Say what <b>MOST</b> people say</>, text: 'Match a friend: +30!' },
  stray: { title: 'Stray!', goal: <>Say what almost <b>NOBODY</b> says</>, text: 'Match a friend: only 30!' },
}

/** Plays a sound once as something shows up. */
function useSound(play, delay = 0) {
  const [first] = useState(() => play)
  useEffect(() => {
    if (!first) return
    const t = setTimeout(first, delay)
    return () => clearTimeout(t)
  }, [first, delay])
}

/** A card that's dealt from the deck. */
function Arrive({ deal, children }) {
  const [turn] = useCardMoves(deal ? 'deal' : null)
  return <FlipCard turn={turn}>{children}</FlipCard>
}

/** At the top of a card, like the daily's: which one it is, and (with `side`) what to do on it. */
function CardTop({ barn, side }) {
  const { card, cards, golden } = barn.round
  const over = barn.phase === 'reveal'
  const questions = Array.from({ length: cards * 2 }, (_, i) => {
    const n = Math.floor(i / 2) + 1
    const label = i % 2 ? 'stray' : 'herd'
    return { position: i + 1, card: n, label, state: n < card || (n === card && (over || (side === 'stray' && label === 'herd'))) ? 'locked' : 'new' }
  })
  return (
    <>
      <p className="daily-card__meta card-top">
        <span className="card-top__card">
          <Deck questions={questions} active={card} golden /> Question {card} of {cards}
        </span>
        {golden && <span className="barn-golden">Double points</span>}
        {side && <RuleTip barn={barn} label={side} />}
      </p>
      {side && <SideBanner label={side} />}
    </>
  )
}

/** A "?" at the top of a round's card: tap (or hover) it for the round's rule. */
function RuleTip({ barn, label }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const box = useRef(null)
  useEffect(() => {
    if (!open) return
    // a tap anywhere else closes it
    const close = (e) => !box.current?.contains(e.target) && setOpen(false)
    const t = setTimeout(() => window.addEventListener('pointerdown', close), 0)
    return () => {
      clearTimeout(t)
      window.removeEventListener('pointerdown', close)
    }
  }, [open])
  const rule = RULES[label]
  if (!rule) return null
  return (
    <span ref={box} className={`rule-tip rule-tip--${label}`} onPointerEnter={(e) => e.pointerType === 'mouse' && setOpen(true)} onPointerLeave={(e) => e.pointerType === 'mouse' && setOpen(false)}>
      <button type="button" className="rule-tip__button" aria-label="What do I do this round?" aria-expanded={open} aria-describedby={open ? id : undefined} onClick={(e) => setOpen((o) => (e.nativeEvent.pointerType === 'mouse' ? true : !o))}>
        ?
      </button>
      {open && (
        <span className="rule-tip__bubble" role="tooltip" id={id}>
          <RuleSticker label={label} colors={pairOf(barn)} small />
          <strong>{rule.title}</strong>
          <span>{rule.goal}</span>
          {rule.text}
        </span>
      )}
    </span>
  )
}

// ---- joining ----

function JoinForm({ initialCode = '', initialName = '', notice, onJoined }) {
  const [code, setCode] = useState(cleanCode(initialCode))
  const [nick, setNick] = useState(initialName)
  const [error, setError] = useState(notice ?? '')
  const [busy, setBusy] = useState(false)
  const join = async (e) => {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    try {
      onJoined(await barnApi.join(code, nick))
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <form className="daily-card barn-join" onSubmit={join}>
      <h2>Join a friend&apos;s room</h2>
      <label className="barn-join__field">
        <span>Room code (4 letters, from your friend)</span>
        <input
          className="barn-join__code"
          value={code}
          onChange={(e) => setCode(cleanCode(e.target.value))}
          placeholder="ABCD"
          maxLength={4}
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          autoFocus={!code}
        />
      </label>
      <label className="barn-join__field">
        <span>Your name</span>
        <input value={nick} onChange={(e) => setNick(e.target.value.slice(0, 16))} placeholder="What should we call you?" maxLength={16} autoComplete="nickname" autoFocus={!!code} />
      </label>
      <button type="submit" className="big-button" disabled={busy || code.length < 4 || !nick.trim()}>
        {busy ? 'Opening the gate...' : 'Join'}
      </button>
      <p className="daily-card__message" aria-live="polite">
        {error && (
          <span key={error} className="daily-card__pop">
            {error}
          </span>
        )}
      </p>
    </form>
  )
}

// ---- the lobby ----

// copy text, even where the clipboard API isn't allowed (plain http on the Wi-Fi)
async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const box = document.createElement('textarea')
    box.value = text
    box.setAttribute('readonly', '')
    box.style.cssText = 'position:fixed;opacity:0;pointer-events:none'
    document.body.append(box)
    box.select()
    const ok = document.execCommand('copy')
    box.remove()
    return ok
  }
}

function CopyCode({ code }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    setCopied(await copyText(code))
    setTimeout(() => setCopied(false), 1500)
  }
  return (
    <button type="button" className="barn-copy" onClick={copy} aria-label={`Copy the code ${code}`}>
      {copied ? 'Copied!' : 'Copy code'}
    </button>
  )
}

function InviteButton({ code }) {
  const [said, setSaid] = useState('')
  const link = `${location.origin}/?flock=${code}`
  const invite = async () => {
    const text = `Come play Herd or Stray with me! Room code ${code}`
    try {
      if (navigator.share) await navigator.share({ text, url: link })
      else setSaid((await copyText(`${text}: ${link}`)) ? 'Link copied!' : `Share the code: ${code}`)
    } catch (err) {
      if (err?.name !== 'AbortError') setSaid(`Share the code: ${code}`)
    }
    setTimeout(() => setSaid(''), 2000)
  }
  return (
    <>
      <button type="button" onClick={invite}>
        Send an invite link
      </button>
      <span className="share-said" aria-live="polite">
        {said && <span className="daily-card__pop">{said}</span>}
      </span>
    </>
  )
}

// the game's settings in words
const rulesText = (barn) => {
  const { cards, timeSeconds, packs } = barn.options
  const names = barn.packs?.filter((p) => packs.includes(p.id)).map((p) => p.name) ?? []
  return `${cards} questions · ${timeSeconds} seconds per answer · ${packsText(names, barn.packs?.length)}`
}
const packsText = (names, all) =>
  !names.length ? 'No topics picked' : names.length === all ? 'All topics' : names.length > 2 ? `${names.length} topics` : names.join(' & ')

// Packs: a dropdown of tick boxes, with select all / deselect all (the game
// needs at least one to start)
function PacksDropdown({ barn, act }) {
  const { packs } = barn.options
  const names = barn.packs.filter((p) => packs.includes(p.id)).map((p) => p.name)
  const all = packs.length === barn.packs.length
  const set = (next) => act(() => barnApi.options(barn.code, { packs: next }))
  const toggle = (id) => set(packs.includes(id) ? packs.filter((p) => p !== id) : [...packs, id])
  return (
    <div className="pack-drop">
      <span className="picker__label">Topics</span>
      <details>
        <summary>{packsText(names, barn.packs.length)}</summary>
        <div className="pack-drop__list">
          <button type="button" className="pack-drop__all" onClick={() => set(all ? [] : barn.packs.map((p) => p.id))}>
            {all ? 'Deselect all' : 'Select all'}
          </button>
          <ul>
            {barn.packs.map((p) => {
              const on = packs.includes(p.id)
              return (
                <li key={p.id} className={on ? 'is-on' : ''}>
                  <label>
                    <input type="checkbox" checked={on} onChange={() => toggle(p.id)} />
                    <span className="pack-drop__box" aria-hidden="true" />
                    {p.name}
                  </label>
                </li>
              )
            })}
          </ul>
        </div>
      </details>
    </div>
  )
}

// The Customize pop-up: your sheep's colour, and (for the host) the game's settings
function Customize({ barn, act, onClose }) {
  const me = barn.players.find((p) => p.seat === barn.you)
  const isHost = barn.you === barn.host
  const host = barn.players.find((p) => p.seat === barn.host)
  const taken = new Set(barn.players.filter((p) => p.seat !== barn.you).map((p) => p.color))
  const { cards, timeSeconds, wolfChance = 10 } = barn.options
  const [kennel, setKennel] = useState(false)
  const leaveKennel = useCallback(() => {
    setKennel(false)
    act(() => barnApi.dog(barn.code)) // so everyone sees it
  }, [act, barn.code])
  useEffect(() => {
    if (kennel) return // (Escape is the kennel's while it's open)
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, kennel])
  return (
    <div className="barn-modal" onClick={onClose}>
      <section className="daily-card barn-modal__card" role="dialog" aria-modal="true" aria-label="Change your look and the game" onClick={(e) => e.stopPropagation()}>
        <h2>{isHost ? 'Your look & the game' : 'Your look'}</h2>
        <fieldset className="choice">
          <legend>Your sheep</legend>
          <div className="barn-preview" aria-live="polite">
            <span className="barn-preview__pen">
              <Puff key={me?.color} color={me?.color ?? 'white'} action="walking" />
            </span>
            <span className="barn-preview__name">
              <small>You are</small>
              <strong>{SHEEP_COLORS[me?.color]?.name ?? 'Snow'}</strong>
            </span>
          </div>
          <div className="barn-colors">
            {Object.entries(SHEEP_COLORS).map(([key, c]) => (
              <button
                key={key}
                type="button"
                aria-pressed={me?.color === key}
                aria-label={c.name}
                title={taken.has(key) ? `${c.name} (taken)` : c.name}
                disabled={taken.has(key)}
                onClick={() => act(() => barnApi.color(barn.code, key))}
              >
                <Puff color={key} />
                <span className="barn-colors__name">{c.name}</span>
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset className="choice">
          <legend>Your sheepdog</legend>
          <div className="barn-preview barn-preview--dog">
            <span className="barn-preview__pen">
              <DogPicture look={me?.dog} pose="wag" />
            </span>
            <span className="barn-preview__name">
              <strong>{me?.dog?.name}</strong>
              <button type="button" onClick={() => setKennel(true)}>
                Change
              </button>
            </span>
          </div>
        </fieldset>
        {kennel && <Kennel level={myFarm().rank.level} onClose={leaveKennel} />}
        {isHost ? (
          <>
            <div className="barn-pickers">
              <ScrollPicker label="Questions" options={CARD_CHOICES} value={cards} onChange={(n) => act(() => barnApi.options(barn.code, { cards: n }))} />
              <ScrollPicker
                label="Seconds"
                options={TIME_CHOICES}
                value={timeSeconds}
                format={(t) => `${t}s`}
                onChange={(t) => act(() => barnApi.options(barn.code, { timeSeconds: t }))}
              />
              <ScrollPicker
                label="Wolf"
                options={WOLF_CHOICES}
                value={wolfChance}
                format={(w) => `${w}%`}
                onChange={(w) => act(() => barnApi.options(barn.code, { wolfChance: w }))}
              />
            </div>
            <p className="barn-pickers__note">Seconds: for each answer. Wolf: the chance he turns up after a question and chases someone&apos;s points.</p>
            <PacksDropdown barn={barn} act={act} />
          </>
        ) : (
          <p className="barn-rules">
            {host?.name ?? 'The host'} picks the game: {rulesText(barn)}
          </p>
        )}
        <button type="button" className="big-button" onClick={onClose}>
          Done
        </button>
      </section>
    </div>
  )
}

// The lobby, as three steps: send the code, wait for friends, start
// private (you need the code) or public (it's in the list on the title screen): the host's pick
function WhoCanJoin({ barn, act, isHost }) {
  const open = !!barn.options.public
  if (!isHost) return open ? <p className="barn-rules">This room is public: anyone can join it from the list of games.</p> : null
  const pick = (to) => to !== open && act(() => barnApi.options(barn.code, { public: to }))
  return (
    <fieldset className="choice barn-who">
      <legend>Who can join?</legend>
      <div className="choice__options">
        <button type="button" aria-pressed={!open} onClick={() => pick(false)}>
          Private
        </button>
        <button type="button" aria-pressed={open} onClick={() => pick(true)}>
          Public
        </button>
      </div>
      <small>{open ? 'Anyone can join. Your room is in the public games list, with your name on it.' : 'Only people with the code.'}</small>
    </fieldset>
  )
}

function Lobby({ barn, act }) {
  const [customizing, setCustomizing] = useState(false)
  const isHost = barn.you === barn.host
  const host = barn.players.find((p) => p.seat === barn.host)
  const enough = barn.players.length >= 2
  const packs = barn.options.packs.length > 0
  return (
    <section className="daily-card barn-lobby">
      <h2 className="barn-step">
        <b>1</b> Send this code to your friends
      </h2>
      <div className="barn-code-row">
        <p className="barn-code" aria-label={`Room code ${barn.code.split('').join(' ')}`}>
          {barn.code.split('').map((c, i) => (
            <span key={i}>{c}</span>
          ))}
        </p>
      </div>
      <div className="barn-invite">
        <CopyCode code={barn.code} />
        <InviteButton code={barn.code} />
      </div>
      <WhoCanJoin barn={barn} act={act} isHost={isHost} />

      <h2 className="barn-step">
        <b>2</b> Wait for them here <small>{barn.players.length} of 12 in</small>
      </h2>
      <ul className="barn-players">
        {barn.players.map((p) => (
          <li key={p.seat} className={p.away ? 'is-away' : ''}>
            <Puff color={p.color} />
            <DogPicture look={p.dog} scale={1} title={`${p.name}'s dog, ${p.dog.name}`} />
            <span className="barn-players__name">{p.name}</span>
            {p.seat === barn.host && p.seat !== barn.you && <span className="barn-tag">host</span>}
            {p.seat === barn.you && <span className="barn-tag barn-tag--you">you</span>}
            {p.away && <span className="barn-tag barn-tag--away">away</span>}
          </li>
        ))}
      </ul>
      <button type="button" className="barn-customize" onClick={() => setCustomizing(true)}>
        {isHost ? 'Change my look or the game' : 'Change my look'}
      </button>

      <h2 className="barn-step">
        <b>3</b> {isHost ? 'Start when everyone is in' : `${host?.name ?? 'The host'} starts the game`}
      </h2>
      {isHost ? (
        <button type="button" className="big-button barn-start" disabled={!enough || !packs} onClick={() => act(() => barnApi.start(barn.code))}>
          {!enough ? 'Waiting for 1 more player...' : !packs ? 'Pick a topic first' : `Start the game (${barn.players.length} players)`}
        </button>
      ) : (
        <p className="barn-waiting">Waiting for {host?.name ?? 'the host'} to press Start...</p>
      )}
      <p className="barn-rules">{rulesText(barn)}</p>
      {customizing && <Customize barn={barn} act={act} onClose={() => setCustomizing(false)} />}
    </section>
  )
}

// ---- a round ----

// The card is dealt; then, just as the time's up, it's slapped over to its question
function Slam({ barn }) {
  const { card, cards, golden } = barn.round
  const [turn, move] = useCardMoves('deal')
  const [endsAt] = useState(() => barn.receivedAt + barn.endsInMs)
  useSound(sfx.deal)
  useEffect(() => {
    // (it stays off until the question is here)
    const t = setTimeout(() => move('slap', 'in', () => new Promise(() => {})), Math.max(0, endsAt - performance.now() - (isStill() ? FLIP_MS : SLAP_MS)))
    return () => clearTimeout(t)
  }, [endsAt, move])
  return (
    <FlipCard turn={turn}>
      <CardBack icon={golden ? 'shamrock' : 'ram'} className={`barn-slam${golden ? ' barn-slam--golden' : ''}`} aria-live="assertive">
        <p className="barn-slam__card">
          Question {card} of {cards}
        </p>
        {golden && <p className="barn-golden">Golden card: double points!</p>}
        {card === 1 && (
          <div className="barn-slam__rules">
            <p>You answer it twice:</p>
            {['herd', 'stray'].map((side) => (
              <div key={side}>
                <SideBanner label={side} />
                <small>{RULES[side].text}</small>
              </div>
            ))}
          </div>
        )}
      </CardBack>
    </FlipCard>
  )
}

const timeLeft = (barn, side) => Math.max(0, Math.min(barn.round.limitMs, barn.round.leftMs[side] - (performance.now() - barn.receivedAt)))

/**
 * Your card: its Herd side, slapped over to its Stray side the moment you're
 * done with it (each player at their own speed), then a list of who's still going.
 * `onSide`: says which side is up, for the meadow behind.
 */
function Answering({ barn, onSide }) {
  const { round } = barn
  const latest = useRef(barn)
  useEffect(() => {
    latest.current = barn
  })
  // (a refresh comes back to the side you were on)
  const [at, setAt] = useState(() => {
    const side = round.yours?.stray || !timeLeft(barn, 'stray') ? 'done' : round.side
    return { side, remainingMs: side === 'done' ? 0 : timeLeft(barn, side) }
  })
  const [turn, move] = useCardMoves('in')
  const { side } = at
  useEffect(() => onSide(side === 'herd' ? 'herd' : 'stray'), [side, onSide])
  const [api] = useState(() => ({ answer: (which, text) => barnApi.answer(barn.code, text, which) }))
  const next = () => {
    if (side === 'stray') return setAt({ side: 'done' })
    move('slap', 'in', () => setAt({ side: 'stray', remainingMs: timeLeft(latest.current, 'stray') }))
  }
  if (side !== 'done')
    return (
      <FlipCard turn={turn}>
        <Question
          key={side}
          q={{ position: side, label: side, prompt: round.prompt, example: round.example, remainingMs: at.remainingMs }}
          limitMs={round.limitMs}
          side={side}
          api={api}
          onLocked={next}
          meta={<CardTop barn={barn} side={side} />}
        />
      </FlipCard>
    )
  const waiting = barn.players.filter((p) => !p.answered && !p.away)
  return (
    <FlipCard turn={null}>
      <section className="daily-card barn-wait">
        <CardTop barn={barn} />
        <h2 className="daily-card__prompt">{round.prompt}</h2>
        <div className="card-sides">
          {['herd', 'stray'].map((x) => (
            <div key={x} className={`card-side card-side--${x}`}>
              <LabelBadge label={x} />
              <span className="card-side__answer">{round.yours?.[x] ?? 'Time ran out'}</span>
            </div>
          ))}
        </div>
        <p className="barn-waiting">{waiting.length ? `Done! Waiting for ${waiting.length > 3 ? `${waiting.length} players` : nameList(barn, waiting.map((p) => p.seat))}...` : "Everyone's in!"}</p>
        <ul className="barn-inlist">
          {barn.players.map((p) => (
            <li key={p.seat} className={p.answered ? 'is-in' : ''} title={p.name}>
              <Puff color={p.color} />
              <span>{p.answered ? '✓' : '...'}</span>
            </li>
          ))}
        </ul>
      </section>
    </FlipCard>
  )
}

// ---- the wolf's visit ----

const nameList = (barn, seats) => {
  const names = seats.map((s) => nameOf(barn, s))
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : (names[0] ?? '')
}

/**
 * The wolf's about and you're safe: send your dog to guard one of the players
 * in danger. Tap another to change your mind.
 */
function SendDog({ barn, act }) {
  const sv = barn.survival
  const dog = dogOf(barn, barn.you)
  const [asked, setAsked] = useState(null) // (straight away, before the server answers)
  const sent = asked ?? sv.guards?.[barn.you]
  const send = (seat) => {
    if (seat === sent) return
    setAsked(seat)
    sfx.callShep('away')
    sfx.woof({ wait: 0.75 })
    act(() => barnApi.guard(barn.code, seat).finally(() => setAsked(null)))
  }
  return (
    <div className="send-dog">
      <p className="send-dog__title">
        <DogPicture look={dog} pose={sent ? 'run' : 'wag'} />
        <span>
          <strong>{sent ? `${dog.name} is guarding ${nameOf(barn, sent)}!` : `Send ${dog.name} to guard someone!`}</strong>
          <small>If the wolf gets them, they lose half as much and you win {sv.guardWins}.</small>
        </span>
      </p>
      <div className="send-dog__who">
        {sv.seats.map((s) => (
          <button key={s} type="button" data-sound="none" aria-pressed={s === sent} onClick={() => send(s)}>
            <Puff color={colorOf(barn, s)} />
            {nameOf(barn, s)}
          </button>
        ))}
      </div>
    </div>
  )
}

/** The dogs guarding a player in danger, if any. */
function Guards({ barn, seat }) {
  const guards = Object.keys(barn.survival.guards ?? {}).filter((g) => barn.survival.guards[g] === seat)
  return guards.map((g) => <DogPicture key={g} look={dogOf(barn, g)} scale={1} title={`${dogOf(barn, g)?.name}, on guard`} />)
}

/** For a player in danger: whose dogs have come. */
function GuardedBy({ barn }) {
  const guards = Object.keys(barn.survival.guards ?? {}).filter((g) => barn.survival.guards[g] === barn.you)
  if (!guards.length) return null
  const names = guards.map((g) => dogOf(barn, g)?.name)
  return (
    <span className="guarded-by">
      <DogPicture look={dogOf(barn, guards[0])} scale={1} />
      {names.length > 2 ? `${names.length} dogs are` : `${names.join(' and ')} ${names.length > 1 ? 'are' : 'is'}`} guarding you!
    </span>
  )
}

/** What's going on, for whoever just looked up: the wolf is after someone. */
function WolfRule({ barn }) {
  const sv = barn.survival
  const cost = `${Math.round(sv.wolfTakes * 100)}%`
  return (
    <>
      <p className="barn-danger__title">
        <Sticker name="wolf" /> The wolf is here!
      </p>
      <p className="barn-danger__rule">
        {sv.picked
          ? `He's after you! Give an answer almost nobody says (${sv.surviveAt} points or more), or lose ${cost} of your points.`
          : `He's after ${nameList(barn, sv.seats)}! They need an answer almost nobody says, or they lose ${cost} of their points.`}
      </p>
    </>
  )
}

/** Sends what you type in the survival round, a few times a second at most, so the others see it live. */
function useLiveTyping(code) {
  const state = useRef({ sent: '', next: null, timer: null })
  useEffect(() => () => clearTimeout(state.current.timer), [])
  return useCallback(
    (text) => {
      const st = state.current
      st.next = text
      if (st.timer) return
      const flush = () => {
        st.timer = null
        if (st.next == null || st.next === st.sent) return
        st.sent = st.next
        barnApi.typing(code, st.next).catch(() => {})
        st.timer = setTimeout(flush, 300)
      }
      flush()
    },
    [code],
  )
}

function Survive({ barn, act }) {
  const sv = barn.survival
  useSound(sfx.howl)
  const [asking] = useState(() => sv.picked && !sv.yours)
  const [done, setDone] = useState(false)
  const [api] = useState(() => ({ answer: (_position, text) => barnApi.answer(barn.code, text) }))
  const [remainingMs] = useState(() => Math.max(0, sv.remainingMs - (performance.now() - barn.receivedAt)))
  const onText = useLiveTyping(barn.code)
  if (asking && !done) {
    return (
      <Question
        q={{ position: 'wolf', number: 1, label: 'stray', prompt: sv.prompt, example: sv.example, remainingMs }}
        limitMs={sv.limitMs}
        api={api}
        onText={onText}
        onLocked={() => setDone(true)}
        meta={
          <>
            <WolfRule barn={barn} />
            <GuardedBy barn={barn} />
          </>
        }
      />
    )
  }
  return (
    <section className="daily-card barn-wait barn-danger">
      <WolfRule barn={barn} />
      <h2 className="daily-card__prompt">{sv.prompt}</h2>
      {sv.picked ? (
        <p className="barn-locked">{sv.yours ? <>Locked in: <strong>{sv.yours}</strong></> : "Time's up!"}</p>
      ) : (
        <SendDog barn={barn} act={act} />
      )}
      {/* what each of them is typing, live */}
      <ul className="barn-live">
        {sv.seats.map((s) => {
          const said = sv.said?.[s]
          const draft = sv.drafts?.[s]
          return (
            <li key={s} className={said ? 'is-in' : ''}>
              <Puff color={colorOf(barn, s)} />
              <span className="barn-live__who">{nameOf(barn, s)}</span>
              <Guards barn={barn} seat={s} />
              <span className={`barn-live__text${said ? '' : ' is-typing'}`}>
                {said ? <>✓ {said}</> : draft || '...'}
              </span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function Fate({ barn, act }) {
  const sv = barn.survival
  const mine = sv.result?.find((r) => r.seat === barn.you)
  const saved = (sv.result ?? []).filter((r) => r.savedBy?.length)
  const myDogSaved = saved.find((r) => r.savedBy.includes(barn.you))
  useSound(mine && (mine.safe ? () => sfx.landed(MAX_POINTS) : saved.includes(mine) ? () => sfx.growl() : sfx.timeUp), 500)
  useSound(myDogSaved && (() => sfx.growl()), 900)
  return (
    <section className="daily-card daily-card--compact daily-card--enter barn-danger">
      <p className="daily-card__meta barn-danger__meta">
        <Sticker name="wolf" /> The wolf&apos;s visit
      </p>
      <h2 className="daily-card__prompt">{sv.prompt}</h2>
      <ul className="barn-fate">
        {(sv.result ?? []).map((r, i) => (
          <li key={r.seat} className={`barn-pop ${r.safe ? 'is-safe' : r.savedBy?.length ? 'is-saved' : 'is-taken'}`} style={pop(i)}>
            <Puff color={colorOf(barn, r.seat)} />
            <span className="barn-fate__who">
              <strong>{nameOf(barn, r.seat)}</strong>
              <small>{r.answer ? `${r.answer} · worth ${r.points}` : 'No answer'}</small>
            </span>
            {r.savedBy?.length > 0 && <DogPicture look={dogOf(barn, r.savedBy[0])} pose="wag" scale={1} />}
            <span className="barn-fate__end">
              {r.safe ? 'Safe!' : r.savedBy?.length ? `Saved by ${r.savedBy.length > 1 ? `${r.savedBy.length} dogs` : (dogOf(barn, r.savedBy[0])?.name ?? 'a dog')}!${r.lost ? ` −${r.lost}` : ''}` : `Taken! −${r.lost}`}
            </span>
          </li>
        ))}
      </ul>
      {myDogSaved && (
        <p className="barn-gooddog barn-pop" style={pop(sv.result.length)}>
          <DogPicture look={dogOf(barn, barn.you)} pose="wag" />
          Good dog, {dogOf(barn, barn.you)?.name}! +{sv.guardWins}
        </p>
      )}
      <NextBar barn={barn} act={act} label="Next question" />
    </section>
  )
}

function NextBar({ barn, act, label }) {
  const left = useSecondsLeft(barn)
  const isHost = barn.you === barn.host
  return isHost ? (
    <button type="button" className="big-button" onClick={() => act(() => barnApi.next(barn.code))}>
      {label} <span className="next-in">{left ?? ''}</span>
    </button>
  ) : (
    <p className="barn-waiting">
      {label} in {left ?? '...'}
    </p>
  )
}

const ROW_PX = 74 // a player's row on the scores (Friends.css)

/** What one player said on one side, and what it won. Tap it to like it. */
function Said({ barn, act, seat, side }) {
  const r = barn.result[side]
  const group = r.groups.find((g) => g.seats.includes(seat))
  if (!group) return <span className={`said said--${side} is-asleep`}>no answer</span>
  const { sheep, mine } = r.reactions[group.key] ?? { sheep: 0, mine: [] }
  return (
    <button
      type="button"
      className={`said said--${side}`}
      aria-pressed={mine.includes('sheep')}
      aria-label={`${group.name}, ${r.points[seat]?.total ?? 0} points. Like this answer`}
      title={group.name}
      onClick={() => act(() => barnApi.react(barn.code, side, group.key, 'sheep'))}
    >
      <span className="said__name">{group.name}</span>
      <em>+{r.points[seat]?.total ?? 0}</em>
      {sheep > 0 && (
        <span className="said__likes">
          <Sticker name="sheep" />
          {sheep}
        </span>
      )}
    </button>
  )
}

/** The card's scores, all in one place: yours, then everyone's answers on the leaderboard (rows slide to their new places). */
function Results({ barn, act }) {
  const { round, result } = barn
  const [settled, setSettled] = useState(false)
  const won = (seat, key) => ['herd', 'stray'].reduce((n, side) => n + (result[side].points[seat]?.[key] ?? 0), 0)
  const mine = won(barn.you, 'base')
  const most = 2 * MAX_POINTS
  useEffect(() => {
    const t = setTimeout(() => setSettled(true), 2200)
    return () => clearTimeout(t)
  }, [])
  const shown = (p) => (settled ? p.score : p.score - won(p.seat, 'total'))
  const ranked = [...barn.players].sort((a, b) => shown(b) - shown(a))
  const place = (p) => 1 + barn.players.filter((x) => shown(x) > shown(p)).length // (the same score: the same place)
  const { top, rarest } = result.herd.world ?? {}
  const last = round.card === round.cards
  return (
    <section className="daily-card daily-card--compact daily-card--enter barn-results">
      <CardTop barn={barn} />
      <h2 className="daily-card__prompt">{round.prompt}</h2>
      <ScoreMeter
        value={won(barn.you, 'total')}
        title={flipName(mine, most)}
        best={mine >= most}
        onLand={() => {
          sfx.landed(mine / 2)
          if (mine >= most) celebrate()
        }}
      />
      <StrayLine
        sides={['herd', 'stray'].map((side) => ({ label: side, points: result[side].points[barn.you]?.base ?? 0, timedOut: result[side].asleep.includes(barn.you) }))}
      />
      <div className="card-sides">
        {['herd', 'stray'].map((side) => {
          const group = result[side].groups.find((g) => g.seats.includes(barn.you))
          return (
            <div key={side} className={`card-side card-side--${side}`}>
              <LabelBadge label={side} />
              <span className="card-side__answer">{group?.name ?? '...'}</span>
              <span className="card-side__points">+{result[side].points[barn.you]?.total ?? 0}</span>
              <small>{adviceFor(side, group)}</small>
            </div>
          )
        })}
      </div>
      {top?.name && (
        <p className="card-peek">
          <span>
            Most said: {top.name}
            {rarest?.name && ` · Rare find: ${rarest.name}`}
          </span>
        </p>
      )}
      <NextBar barn={barn} act={act} label={last ? 'See who won' : round.cards - round.card === 1 ? 'Golden question' : 'Next question'} />
      <h3 className="barn-heading">
        Scores <small>tap an answer to like it</small>
      </h3>
      <ol className="barn-board__list" style={{ height: `${barn.players.length * ROW_PX - 6}px` }}>
        {barn.players.map((p) => (
          <li key={p.seat} className={p.seat === barn.you ? 'is-you' : ''} style={{ top: `${ranked.indexOf(p) * ROW_PX}px` }}>
            <span className="barn-board__rank">{place(p)}</span>
            <Puff color={p.color} />
            <span className="barn-board__name">{nameOf(barn, p.seat)}</span>
            {/* (it's added in when the rows slide) */}
            {!settled && <em className="barn-board__delta">+{won(p.seat, 'total')}</em>}
            <span className="barn-board__score">{shown(p)}</span>
            <span className="barn-board__said">
              <Said barn={barn} act={act} seat={p.seat} side="herd" />
              <Said barn={barn} act={act} seat={p.seat} side="stray" />
            </span>
          </li>
        ))}
      </ol>
    </section>
  )
}

const AWARD_STICKER = { shepherd: 'crown', wolf: 'wolf', twins: 'sheep', flip: 'crown' } // (Top Dog shows the dog itself)

// the end comes in one at a time: the awards, then the standings from last
// place up, then the winner
const POP_MS = 700
const pop = (i) => ({ animationDelay: `${300 + i * POP_MS}ms` })

// did you and a friend say the same thing on a Stray side?
const clashedWith = (barn) =>
  !!barn.history?.some((h) => h.label === 'stray' && h.answers[barn.you] && Object.entries(h.answers).some(([seat, said]) => seat !== barn.you && said === h.answers[barn.you]))

function End({ barn, act, onLeave }) {
  const ranked = [...barn.players].sort((a, b) => b.score - a.score)
  const isHost = barn.you === barn.host
  const host = barn.players.find((p) => p.seat === barn.host)
  const top = ranked[0]?.score ?? 0
  const winners = ranked.filter((p) => p.score === top && top > 0) // (a tie: they share it)
  const youWon = winners.some((p) => p.seat === barn.you)
  const awards = barn.awards ?? []
  const last = awards.length + ranked.length // the winner's turn
  // a game with friends can win you a sheep too
  const [won] = useState(() => collect(`party:${barn.code}-${barn.game}`, {
      mode: 'party',
      winner: youWon,
      margin: youWon ? top - (ranked.find((p) => p.score < top)?.score ?? top) : 0,
      prizes: awards.filter((a) => a.seats.includes(barn.you)).length,
      clashed: clashedWith(barn),
    }))
  useSound(() => {
    sfx.finale(youWon ? 1 : 0.5)
    if (youWon) celebrate()
  }, 300 + last * POP_MS)
  return (
    <section className="daily-card daily-card--enter barn-end">
      <p className="daily-card__meta">Game over</p>
      {awards.length > 0 && (
        <ul className="barn-awards">
          {awards.map((a, i) => (
            <li key={a.id} className="barn-pop" style={pop(i)}>
              {a.id === 'dog' ? <DogPicture look={dogOf(barn, a.seats[0])} scale={1.5} /> : <Sticker name={AWARD_STICKER[a.id]} />}
              <span>
                <strong>{a.name}</strong>
                <span className="barn-awards__who">{a.seats.map((s) => nameOf(barn, s)).join(' & ')}</span>
                <small>{a.about}</small>
              </span>
            </li>
          ))}
        </ul>
      )}
      <ol className="barn-standings">
        {ranked.map((p, i) => (
          <li key={p.seat} className={`barn-pop${p.seat === barn.you ? ' is-you' : ''}`} style={pop(awards.length + ranked.length - 1 - i)}>
            <span className="barn-standings__rank">{1 + ranked.filter((x) => x.score > p.score).length}</span>
            <Puff color={p.color} />
            <DogPicture look={p.dog} scale={1} /> {p.seat === barn.you ? 'You' : p.name} <strong>{p.score}</strong>
          </li>
        ))}
      </ol>
      {winners.length > 0 && (
        <p className="barn-winner barn-pop barn-pop--big" style={pop(last)}>
          <Sticker name="crown" />
          {winners.length > 2 ? `A ${winners.length}-way tie!` : winners.length > 1 ? `${nameList(barn, winners.map((p) => p.seat))} tie!` : youWon ? 'You win!' : `${winners[0].name} wins!`} <small>{top} points</small>
        </p>
      )}
      <NewSheep result={won} />
      <Folds items={[{ id: 'farm', label: 'Your farm', body: <FarmSoFar farm={won.farm} /> }]} />
      {barn.history?.length > 0 && <Answers barn={barn} />}
      <div className="final__buttons">
        {isHost ? (
          <button type="button" className="final__wide" onClick={() => act(() => barnApi.again(barn.code))}>
            Play again with these friends
          </button>
        ) : (
          <p className="barn-waiting final__wide">Waiting for {host?.name ?? 'the host'} to play again...</p>
        )}
        <button type="button" className="final__wide" onClick={onLeave}>
          Leave the room
        </button>
      </div>
    </section>
  )
}

// what everyone said, card by card (folded away, to read at your own pace)
function Answers({ barn }) {
  const cards = [...new Set(barn.history.map((h) => h.card))].map((card) => barn.history.filter((h) => h.card === card))
  return (
    <details className="barn-answers">
      <summary>Everyone&apos;s answers</summary>
      <ol>
        {cards.map((sides) => (
          <li key={sides[0].card}>
            <p className="barn-answers__prompt">{sides[0].prompt}</p>
            <ul>
              {barn.players.map((p) => (
                <li key={p.seat} className={p.seat === barn.you ? 'is-you' : ''}>
                  <Puff color={p.color} />
                  <span className="barn-answers__who">{nameOf(barn, p.seat)}</span>
                  {sides.map((h) => (
                    <strong key={h.label} className={`barn-answers__said barn-answers__said--${h.label}`}>
                      {h.answers[p.seat] ?? <em>asleep</em>}
                    </strong>
                  ))}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
    </details>
  )
}

// the room ended under you (everyone else left)
function Closed({ barn, onLeave }) {
  return (
    <section className="daily-card daily-card--enter barn-closed">
      <Sticker name="z" />
      <h2>{barn.closed ?? 'Room ended due to not enough players.'}</h2>
      <button type="button" className="big-button" onClick={onLeave}>
        Main menu
      </button>
    </section>
  )
}

// ---- the screen ----

const LOOK_MS = 4500 // how long the meadow acts out each side of the scores

/**
 * The room as the meadow behind acts it out, one side at a time: day while your
 * Herd side is up, night for your Stray one; then where everyone's sheep ended
 * up on each side, and the crown for whoever's in the lead.
 */
function useMeadow(barn, side) {
  const key = barn?.phase === 'reveal' ? `${barn.game}-${barn.round.card}` : null
  const [act, setAct] = useState({ key: null, n: 0 })
  useEffect(() => {
    if (!key) return
    const timers = [1, 2].map((n) => setTimeout(() => setAct({ key, n }), n * LOOK_MS))
    return () => timers.forEach(clearTimeout)
  }, [key])
  return useMemo(() => {
    if (!barn?.round) return barn
    const n = act.key === key ? act.n : 0
    const label = barn.phase === 'reveal' ? (n ? 'stray' : 'herd') : barn.phase === 'answer' ? side : 'herd'
    const round = { ...barn.round, label, number: `${barn.round.card}-${label}` }
    if (barn.phase !== 'reveal') return { ...barn, round }
    return { ...barn, phase: n > 1 ? 'board' : 'reveal', round, result: barn.result[label] }
  }, [barn, side, act, key])
}

export default function FriendsScreen({ mode, name, initialCode, onBack }) {
  const [code, setCode] = useState(() => (mode === 'barn' ? savedBarn() : null))
  const [notice, setNotice] = useState('')
  const { barn, error, accept } = useBarn(code)
  const [side, setSide] = useState('herd') // the side of your card that's up
  const meadow = useMeadow(barn, side)

  // out on the green: the title's countryside rests (SkyView is over it)
  useEffect(() => {
    document.body.classList.add('at-party')
    setFarm({ visiting: true })
    return () => {
      document.body.classList.remove('at-party')
      setFarm({ visiting: false })
    }
  }, [])

  // Start a barn: make one straight away
  useEffect(() => {
    if (mode !== 'host' || code) return
    creating ??= barnApi.create(name).finally(() => setTimeout(() => (creating = null), 1000))
    creating.then(
      (v) => {
        rememberBarn(v.code)
        accept(v)
        setCode(v.code)
      },
      (err) => setNotice(err.message),
    )
  }, [mode, code, name, accept])

  // the barn closed (or never was): forget it
  const ended = barn?.phase === 'closed'
  useEffect(() => {
    if (error?.gone || ended) rememberBarn(null)
  }, [error, ended])

  const act = useCallback(
    async (fn) => {
      try {
        setNotice('')
        const v = await fn()
        accept(v)
      } catch (err) {
        setNotice(err.message)
      }
    },
    [accept],
  )

  // (you're gone from the room once the barn doors have shut behind you)
  const leave = () =>
    onBack(() => {
      if (code) barnApi.leave(code).catch(() => {})
      rememberBarn(null)
    })

  const joined = (v) => {
    rememberBarn(v.code)
    accept(v)
    setCode(v.code)
  }

  const seated = barn && barn.code === code && barn.you
  let body
  if (mode === 'host' && !code) {
    body = <p className="panel-text">{notice || 'Making a room...'}</p>
  } else if (!code || error?.gone || (barn && barn.code === code && !barn.you)) {
    body = (
      <JoinForm
        initialCode={error?.gone ? '' : (code ?? initialCode ?? '')}
        initialName={name}
        notice={error?.gone ? 'That room has ended. Got another code?' : ''}
        onJoined={joined}
      />
    )
  } else if (!seated) {
    body = <p className="panel-text">{error?.message ?? 'Walking to the room...'}</p>
  } else if (barn.phase === 'closed') body = <Closed barn={barn} onLeave={leave} />
  else if (barn.phase === 'lobby') body = <Lobby barn={barn} act={act} />
  else if (barn.phase === 'slam') body = <Slam barn={barn} />
  else if (barn.phase === 'answer') body = <Answering barn={barn} onSide={setSide} />
  else if (barn.phase === 'survive') body = <Survive barn={barn} act={act} />
  else if (barn.phase === 'fate') body = <Fate barn={barn} act={act} />
  else if (barn.phase === 'reveal') body = <Results barn={barn} act={act} />
  else body = <End key={barn.game} barn={barn} act={act} onLeave={leave} />

  // every step of a game starts afresh; the card itself moves in Slam and Answering
  if (seated && !['lobby', 'closed'].includes(barn.phase)) {
    const key = `${barn.game}-${barn.round?.card ?? 'end'}-${barn.phase}`
    const moves = barn.phase === 'slam' || barn.phase === 'answer'
    body = moves ? <Fragment key={key}>{body}</Fragment> : <Arrive key={key} deal={barn.phase === 'survive'}>{body}</Arrive>
  }

  // (on a big screen these phases' cards sit low, leaving the meadow above for the sheep;
  // on a phone every card stays up top: see .barn--low in Friends.css)
  const low = seated && ['end', 'fate'].includes(barn.phase)
  return (
    <>
      <SkyView barn={seated ? meadow : { players: [], phase: 'lobby', you: null }} />
      <main className={`screen barn${low ? ' barn--low' : ''}`}>
        <div className="daily__top">
          <button type="button" onClick={seated ? leave : () => onBack()}>
            {seated ? 'Leave' : 'Back'}
          </button>
          <h1 className="daily__title">{seated ? `Room ${barn.code}` : 'Friends'}</h1>
        </div>
        {body}
        {seated && (notice || error) && (
          <p className="barn-notice" role="status">
            {notice || error.message}
          </p>
        )}
      </main>
    </>
  )
}
