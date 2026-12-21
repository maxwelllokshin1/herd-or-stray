// Friends mode: a barn of 2 to 12 players on their own phones (see
// api/src/friends/barn.js for the rules). The screen follows the barn: it
// keeps a request open and redraws whenever anything changes.
//
//   join / lobby   code, nickname, sheep colour; the host picks the rounds,
//                  timer and packs
//   each round     the label slams in (the meadow flips to day or night),
//                  everyone answers, the reveal groups the answers (tap a
//                  sheep to like one), then the leaderboard
//   the wolf       between rounds (a 25% chance each time, and at least once a
//                  game): a few players get a Stray question; a common answer
//                  and the wolf drags them off
//   the end        awards, then the standings from last place up to the
//                  winner, one at a time; and play again with the same room
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { LabelBadge, Question } from '../daily/QuestionCard'
import Sticker from '../daily/Sticker'
import SkyView from './SkyView'
import Puff from './Puff'
import ScrollPicker from './ScrollPicker'
import RuleSticker from './RuleSticker'
import { adviceFor, verdictFor } from './verdict'
import { SHEEP_COLORS } from './puffs'
import { barnApi, cleanCode, rememberBarn, savedBarn } from './barnApi'
import '../daily/DailyScreen.css'
import './Friends.css'

const ROUND_CHOICES = [5, 8, 12]
const TIME_CHOICES = [10, 15, 20, 30, 45, 60]
const WOLF_CHOICES = [10, 8, 6, 4, 2] // % chance the wolf comes after a round (barn.js)
const pct = (share) => (share == null ? '' : `${share < 0.01 ? '<1' : Math.round(share * 100)}%`)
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
          setError({ message: 'Lost the flock for a moment. Reconnecting...' })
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
const colorOf = (barn, seat) => barn.players.find((p) => p.seat === seat)?.color ?? 'white'
// your sheep and a friend's, for the rule sticker
const pairOf = (barn) => [colorOf(barn, barn.you), barn.players.find((p) => p.seat !== barn.you)?.color ?? 'cream']

const RULES = {
  herd: { title: 'Herd!', text: 'Match your friends.' },
  stray: { title: 'Stray!', text: 'Say what nobody else will.' },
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
      <h2>Join a flock</h2>
      <label className="barn-join__field">
        <span>Flock code</span>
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
        <span>Nickname</span>
        <input value={nick} onChange={(e) => setNick(e.target.value.slice(0, 16))} placeholder="What should friends call you?" maxLength={16} autoComplete="nickname" autoFocus={!!code} />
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
      {copied ? 'Copied!' : 'Copy'}
    </button>
  )
}

function InviteButton({ code }) {
  const [said, setSaid] = useState('')
  const link = `${location.origin}/?flock=${code}`
  const invite = async () => {
    const text = `Come play Herd or Stray with me! Flock code ${code}`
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
        Invite friends
      </button>
      <span className="share-said" aria-live="polite">
        {said && <span className="daily-card__pop">{said}</span>}
      </span>
    </>
  )
}

// the game's settings in words
const rulesText = (barn) => {
  const { rounds, timeSeconds, packs, wolfChance = 10 } = barn.options
  const names = barn.packs?.filter((p) => packs.includes(p.id)).map((p) => p.name) ?? []
  return `${rounds} rounds · ${timeSeconds}s each · wolf ${wolfChance}% a round · ${packsText(names, barn.packs?.length)}`
}
const packsText = (names, all) =>
  !names.length ? 'No packs picked' : names.length === all ? 'All packs' : names.length > 2 ? `${names.length} packs` : names.join(' & ')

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
      <span className="picker__label">Packs</span>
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
  const { rounds, timeSeconds, wolfChance = 10 } = barn.options
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="barn-modal" onClick={onClose}>
      <section className="daily-card barn-modal__card" role="dialog" aria-modal="true" aria-label="Customize" onClick={(e) => e.stopPropagation()}>
        <h2>Customize</h2>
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
        {isHost ? (
          <>
            <div className="barn-pickers">
              <ScrollPicker label="Rounds" options={ROUND_CHOICES} value={rounds} onChange={(r) => act(() => barnApi.options(barn.code, { rounds: r }))} />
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
            <p className="barn-pickers__note">Wolf: survival round chance per round.</p>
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

// The lobby: the code at the top, the friends under it, then Customize
function Lobby({ barn, act }) {
  const [customizing, setCustomizing] = useState(false)
  const isHost = barn.you === barn.host
  const host = barn.players.find((p) => p.seat === barn.host)
  const enough = barn.players.length >= 2
  const packs = barn.options.packs.length > 0
  return (
    <section className="daily-card barn-lobby">
      <p className="daily-card__meta">Flock code</p>
      <div className="barn-code-row">
        <p className="barn-code" aria-label={`Flock code ${barn.code.split('').join(' ')}`}>
          {barn.code.split('').map((c, i) => (
            <span key={i}>{c}</span>
          ))}
        </p>
        <CopyCode code={barn.code} />
      </div>
      <InviteButton code={barn.code} />

      <h2 className="barn-heading">
        Friends <small>{barn.players.length}/12</small>
      </h2>
      <ul className="barn-players">
        {barn.players.map((p) => (
          <li key={p.seat} className={p.away ? 'is-away' : ''}>
            <Puff color={p.color} />
            <span className="barn-players__name">{p.name}</span>
            {p.seat === barn.host && <span className="barn-tag">host</span>}
            {p.seat === barn.you && <span className="barn-tag barn-tag--you">you</span>}
            {p.away && <span className="barn-tag barn-tag--away">away</span>}
          </li>
        ))}
      </ul>

      <button type="button" className="barn-customize" onClick={() => setCustomizing(true)}>
        Customize
      </button>
      <p className="barn-rules">{rulesText(barn)}</p>

      {isHost ? (
        <button type="button" className="big-button" disabled={!enough || !packs} onClick={() => act(() => barnApi.start(barn.code))}>
          {!enough ? 'Waiting for friends...' : !packs ? 'Pick a pack in Customize' : `Start with ${barn.players.length} sheep`}
        </button>
      ) : (
        <p className="barn-waiting">Waiting for {host?.name ?? 'the host'} to start...</p>
      )}
      {customizing && <Customize barn={barn} act={act} onClose={() => setCustomizing(false)} />}
    </section>
  )
}

// ---- a round ----

function Slam({ barn }) {
  const { label, number, of } = barn.round
  return (
    <section className="barn-slam" aria-live="assertive">
      <p className="daily-card__meta">
        Round {number} of {of}
      </p>
      <p className={`barn-slam__label barn-slam__label--${label}`}>{label === 'herd' ? 'Herd!' : 'Stray!'}</p>
      <p className="barn-slam__hint">{RULES[label]?.text}</p>
      <RuleSticker label={label} colors={pairOf(barn)} />
    </section>
  )
}

function Answering({ barn }) {
  const { round } = barn
  // ask, unless you'd already answered before this phone got here (a refresh);
  // the card stays up until it's done (its green flash, or "Time's up!")
  const [asking] = useState(() => !round.yours)
  const [done, setDone] = useState(false)
  const [api] = useState(() => ({ answer: (_position, text) => barnApi.answer(barn.code, text) }))
  // the time left, counted from when this phone heard about it
  const [remainingMs] = useState(() => Math.max(0, round.remainingMs - (performance.now() - barn.receivedAt)))
  const inCount = barn.players.filter((p) => p.answered).length
  if (asking && !done) {
    return (
      <Question
        q={{ position: round.number, number: round.number, label: round.label, prompt: round.prompt, remainingMs }}
        limitMs={round.limitMs}
        of={round.of}
        api={api}
        onLocked={() => setDone(true)}
        meta={
          <p className="daily-card__meta">
            Round {round.number} of {round.of} <LabelBadge label={round.label} /> <RuleTip barn={barn} label={round.label} />
          </p>
        }
      />
    )
  }
  return (
    <section className="daily-card barn-wait">
      <p className="daily-card__meta">
        Round {round.number} of {round.of} <LabelBadge label={round.label} /> <RuleTip barn={barn} label={round.label} />
      </p>
      <h2 className="daily-card__prompt">{round.prompt}</h2>
      {round.yours ? (
        <p className="barn-locked">
          Locked in: <strong>{round.yours}</strong>
        </p>
      ) : (
        <p className="barn-locked">Time&apos;s up!</p>
      )}
      <p className="barn-waiting">
        Waiting for the flock... {inCount}/{barn.players.length}
      </p>
      <ul className="barn-inlist">
        {barn.players.map((p) => (
          <li key={p.seat} className={p.answered ? 'is-in' : ''} title={p.name}>
            <Puff color={p.color} />
            <span>{p.answered ? '✓' : '...'}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

// ---- the wolf's visit ----

const nameList = (barn, seats) => {
  const names = seats.map((s) => nameOf(barn, s))
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : (names[0] ?? '')
}

function Danger({ barn }) {
  const sv = barn.survival
  return (
    <section className="daily-card daily-card--enter barn-danger" aria-live="assertive">
      <p className="barn-danger__title">
        <Sticker name="wolf" /> Survival round!
      </p>
      <ul className="barn-danger__who">
        {sv.seats.map((s) => (
          <li key={s} className={s === barn.you ? 'is-you' : ''}>
            <Puff color={colorOf(barn, s)} />
            {nameOf(barn, s)}
          </li>
        ))}
      </ul>
      <p className="barn-danger__rule">
        {sv.picked ? 'You’re in danger! ' : `${nameList(barn, sv.seats)} ${sv.seats.length > 1 ? 'are' : 'is'} in danger. `}
        Say something rare or lose {Math.round(sv.wolfTakes * 100)}%.
      </p>
    </section>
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

function Survive({ barn }) {
  const sv = barn.survival
  const [asking] = useState(() => sv.picked && !sv.yours)
  const [done, setDone] = useState(false)
  const [api] = useState(() => ({ answer: (_position, text) => barnApi.answer(barn.code, text) }))
  const [remainingMs] = useState(() => Math.max(0, sv.remainingMs - (performance.now() - barn.receivedAt)))
  const onText = useLiveTyping(barn.code)
  if (asking && !done) {
    return (
      <Question
        q={{ position: 'wolf', number: 1, label: 'stray', prompt: sv.prompt, remainingMs }}
        limitMs={sv.limitMs}
        api={api}
        onText={onText}
        onLocked={() => setDone(true)}
        meta={
          <p className="daily-card__meta barn-danger__meta">
            <Sticker name="wolf" /> Say something rare! <LabelBadge label="stray" />
          </p>
        }
      />
    )
  }
  return (
    <section className="daily-card barn-wait barn-danger">
      <p className="daily-card__meta barn-danger__meta">
        <Sticker name="wolf" /> Survival round <LabelBadge label="stray" />
      </p>
      <h2 className="daily-card__prompt">{sv.prompt}</h2>
      {sv.picked ? (
        <p className="barn-locked">{sv.yours ? <>Locked in: <strong>{sv.yours}</strong></> : "Time's up!"}</p>
      ) : (
        <p className="barn-locked">You&apos;re safe. Watch!</p>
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
  return (
    <section className="daily-card daily-card--compact daily-card--enter barn-danger">
      <p className="daily-card__meta barn-danger__meta">
        <Sticker name="wolf" /> Survival round
      </p>
      <h2 className="daily-card__prompt">{sv.prompt}</h2>
      <ul className="barn-fate">
        {(sv.result ?? []).map((r, i) => (
          <li key={r.seat} className={`barn-pop ${r.safe ? 'is-safe' : 'is-taken'}`} style={pop(i)}>
            <Puff color={colorOf(barn, r.seat)} />
            <span className="barn-fate__who">
              <strong>{nameOf(barn, r.seat)}</strong>
              <small>{r.answer ? `${r.answer} · ${r.points}` : 'No answer'}</small>
            </span>
            <span className="barn-fate__end">{r.safe ? 'Safe!' : `Taken! −${r.lost}`}</span>
          </li>
        ))}
      </ul>
      <NextBar barn={barn} act={act} label="Next round" />
    </section>
  )
}

function NextBar({ barn, act, label = 'Next' }) {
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

function Reveal({ barn, act }) {
  const { round, result } = barn
  const mine = result.points[barn.you]
  const myGroup = result.groups.find((g) => g.seats.includes(barn.you))
  const myVerdict = verdictFor(round.label, myGroup)
  return (
    <section className="daily-card daily-card--compact daily-card--enter barn-reveal">
      <p className="daily-card__meta">
        Round {round.number} of {round.of} <LabelBadge label={round.label} /> <RuleTip barn={barn} label={round.label} />
      </p>
      <h2 className="daily-card__prompt">{round.prompt}</h2>
      <ol className="barn-groups">
        {result.groups.map((g) => {
          const r = result.reactions[g.key] ?? { sheep: 0, mine: [] }
          return (
            <li key={g.key} className={verdictFor(round.label, g).good ? (round.label === 'stray' ? 'is-wolf' : 'is-good') : 'is-bad'}>
              <div className="barn-group__head">
                <strong>{g.name}</strong>
                {/* a lone answer is only a lone wolf (a good thing) on a Stray round */}
                {round.label === 'stray' && verdictFor('stray', g).good ? (
                  <span className="barn-tag barn-tag--wolf">lone wolf</span>
                ) : (
                  <span className="barn-tag">×{g.seats.length}</span>
                )}
                <span className={`barn-tag ${verdictFor(round.label, g).good ? 'barn-tag--good' : 'barn-tag--bad'}`}>{verdictFor(round.label, g).good ? '✓' : '✗'}</span>
                <span className="barn-group__world">{pct(g.share)}</span>
              </div>
              <div className="barn-group__who">
                {g.seats.map((s) => (
                  <span key={s} className={`barn-who${s === barn.you ? ' is-you' : ''}`}>
                    <Puff color={colorOf(barn, s)} />
                    {nameOf(barn, s)} <em>+{result.points[s]?.total ?? 0}</em>
                  </span>
                ))}
              </div>
              <div className="barn-react">
                <button
                  type="button"
                  aria-pressed={r.mine.includes('sheep')}
                  aria-label={`Like ${g.name}`}
                  title="Like this answer"
                  onClick={() => act(() => barnApi.react(barn.code, g.key, 'sheep'))}
                >
                  <Sticker name="sheep" /> {r.sheep || ''}
                </button>
              </div>
            </li>
          )
        })}
      </ol>
      {result.asleep.length > 0 && <p className="barn-asleep">
          <Sticker name="z" />
          Fell asleep: {result.asleep.map((s) => nameOf(barn, s)).join(', ')}</p>}
      {myVerdict && <p className={`barn-verdict ${myVerdict.good ? 'is-good' : 'is-bad'}`}>{adviceFor(round.label, myVerdict)}</p>}
      {mine && (
        <p className="barn-mine">
          You: <strong>+{mine.total}</strong>
        </p>
      )}
      <NextBar barn={barn} act={act} label="Scores" />
    </section>
  )
}

// the leaderboard of sheep: rows slide into their new places
function Board({ barn, act }) {
  const [settled, setSettled] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => setSettled(true), 700)
    return () => clearTimeout(t)
  }, [])
  const delta = (p) => barn.result?.points[p.seat]?.total ?? 0
  const shown = (p) => (settled ? p.score : p.score - delta(p))
  const ranked = [...barn.players].sort((a, b) => shown(b) - shown(a))
  const top = Math.max(1, ...barn.players.map((p) => p.score))
  const last = barn.round.number === barn.round.of
  return (
    <section className="daily-card daily-card--enter barn-board">
      <p className="daily-card__meta">{last ? 'Final round done!' : `After round ${barn.round.number} of ${barn.round.of}`}</p>
      <h2>Leaderboard</h2>
      <ol className="barn-board__list" style={{ height: `${barn.players.length * 42}px` }}>
        {barn.players.map((p) => {
          const rank = ranked.indexOf(p)
          return (
            <li key={p.seat} className={p.seat === barn.you ? 'is-you' : ''} style={{ top: `${rank * 42}px` }}>
              <span className="barn-board__rank">{rank + 1}</span>
              <Puff color={p.color} />
              <span className="barn-board__name">{p.seat === barn.you ? 'You' : p.name}</span>
              <span className="barn-board__bar">
                <span style={{ width: `${(shown(p) / top) * 100}%` }} />
              </span>
              <span className="barn-board__score">{shown(p)}</span>
              <em className="barn-board__delta">{delta(p) > 0 ? `+${delta(p)}` : ''}</em>
            </li>
          )
        })}
      </ol>
      <NextBar barn={barn} act={act} label={last ? 'Awards' : 'Next round'} />
    </section>
  )
}

const AWARD_STICKER = { shepherd: 'crown', wolf: 'wolf', twins: 'sheep' }

// the end comes in one at a time: the awards, then the standings from last
// place up, then the winner
const POP_MS = 700
const pop = (i) => ({ animationDelay: `${300 + i * POP_MS}ms` })

function End({ barn, act, onLeave }) {
  const ranked = [...barn.players].sort((a, b) => b.score - a.score)
  const isHost = barn.you === barn.host
  const host = barn.players.find((p) => p.seat === barn.host)
  const winner = ranked[0]
  const awards = barn.awards ?? []
  const last = awards.length + ranked.length // the winner's turn
  return (
    <section className="daily-card daily-card--enter barn-end">
      <p className="daily-card__meta">Game over</p>
      {awards.length > 0 && (
        <ul className="barn-awards">
          {awards.map((a, i) => (
            <li key={a.id} className="barn-pop" style={pop(i)}>
              <Sticker name={AWARD_STICKER[a.id]} />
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
            <span className="barn-standings__rank">{i + 1}</span>
            <Puff color={p.color} /> {p.seat === barn.you ? 'You' : p.name} <strong>{p.score}</strong>
          </li>
        ))}
      </ol>
      {winner && (
        <p className="barn-winner barn-pop barn-pop--big" style={pop(last)}>
          <Sticker name="crown" />
          {winner.seat === barn.you ? 'You win!' : `${winner.name} wins!`} <small>{winner.score} points</small>
        </p>
      )}
      {barn.history?.length > 0 && <Answers barn={barn} />}
      <div className="final__buttons">
        {isHost ? (
          <button type="button" className="final__wide" onClick={() => act(() => barnApi.again(barn.code))}>
            Play again with this room
          </button>
        ) : (
          <p className="barn-waiting final__wide">Waiting for {host?.name ?? 'the host'} to play again...</p>
        )}
        <button type="button" className="final__wide" onClick={onLeave}>
          Leave flock
        </button>
      </div>
    </section>
  )
}

// what everyone said, round by round (folded away, to read at your own pace)
function Answers({ barn }) {
  return (
    <details className="barn-answers">
      <summary>Everyone&apos;s answers</summary>
      <ol>
        {barn.history.map((h, i) => (
          <li key={i}>
            <p className="barn-answers__prompt">
              <LabelBadge label={h.label} /> {h.prompt}
            </p>
            <ul>
              {barn.players.map((p) => (
                <li key={p.seat} className={p.seat === barn.you ? 'is-you' : ''}>
                  <Puff color={p.color} />
                  <span className="barn-answers__who">{nameOf(barn, p.seat)}</span>
                  <strong>{h.answers[p.seat] ?? <em>asleep</em>}</strong>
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
        Back to the title
      </button>
    </section>
  )
}

// ---- the screen ----

export default function FriendsScreen({ mode, name, initialCode, onBack }) {
  const [code, setCode] = useState(() => (mode === 'barn' ? savedBarn() : null))
  const [notice, setNotice] = useState('')
  const { barn, error, accept } = useBarn(code)

  // up into the sky: the countryside drops away (SkyView.css)
  useEffect(() => {
    document.body.classList.add('sky-high')
    return () => document.body.classList.remove('sky-high')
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

  const act = async (fn) => {
    try {
      setNotice('')
      const v = await fn()
      accept(v)
    } catch (err) {
      setNotice(err.message)
    }
  }

  const leave = async () => {
    if (code) await barnApi.leave(code).catch(() => {})
    rememberBarn(null)
    onBack()
  }

  const joined = (v) => {
    rememberBarn(v.code)
    accept(v)
    setCode(v.code)
  }

  const seated = barn && barn.code === code && barn.you
  let body
  if (mode === 'host' && !code) {
    body = <p className="panel-text">{notice || 'Gathering your flock...'}</p>
  } else if (!code || error?.gone || (barn && barn.code === code && !barn.you)) {
    body = (
      <JoinForm
        initialCode={error?.gone ? '' : (code ?? initialCode ?? '')}
        initialName={name}
        notice={error?.gone ? 'That flock has ended. Got another code?' : ''}
        onJoined={joined}
      />
    )
  } else if (!seated) {
    body = <p className="panel-text">{error?.message ?? 'Walking to the flock...'}</p>
  } else if (barn.phase === 'closed') body = <Closed barn={barn} onLeave={leave} />
  else if (barn.phase === 'lobby') body = <Lobby barn={barn} act={act} />
  else if (barn.phase === 'slam') body = <Slam barn={barn} />
  else if (barn.phase === 'answer') body = <Answering key={`${barn.game}-${barn.round.number}`} barn={barn} />
  else if (barn.phase === 'danger') body = <Danger barn={barn} />
  else if (barn.phase === 'survive') body = <Survive key={`wolf-${barn.game}-${barn.round.number}`} barn={barn} />
  else if (barn.phase === 'fate') body = <Fate barn={barn} act={act} />
  else if (barn.phase === 'reveal') body = <Reveal key={`${barn.game}-${barn.round.number}`} barn={barn} act={act} />
  else if (barn.phase === 'board') body = <Board key={`${barn.game}-${barn.round.number}`} barn={barn} act={act} />
  else body = <End barn={barn} act={act} onLeave={leave} />

  // (on a big screen these phases' cards sit low, leaving the meadow above for the sheep;
  // on a phone every card stays up top: see .barn--low in Friends.css)
  const low = seated && ['board', 'end', 'danger', 'fate'].includes(barn.phase)
  return (
    <>
      <SkyView barn={seated ? barn : { players: [], phase: 'lobby', you: null }} />
      <main className={`screen barn${low ? ' barn--low' : ''}`}>
        <div className="daily__top">
          <button type="button" onClick={seated ? leave : onBack}>
            {seated ? 'Leave' : 'Back'}
          </button>
          <h1 className="daily__title">{seated ? `Flock ${barn.code}` : 'Flock'}</h1>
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
