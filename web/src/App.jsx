import { useCallback, useEffect, useRef, useState } from 'react'
import GearButton from './components/GearButton'
import PixelIcon from './components/PixelIcon'
import VersionTag from './components/VersionTag'
import PixelTitle from './components/PixelTitle'
import DailyScreen from './daily/DailyScreen'
import BestDaily from './daily/BestDaily'
import Week from './daily/Week'
import { myFarm, myFlock } from './daily/collection'
import { gameToday, themeOn, dayAfter, todaysTheme, untilNext } from './daily/themes'
import { setFarm } from './scene/farmStore'
import Tutorial, { TutorialButton } from './tutorial/Tutorial'
import PrivacyNotice, { PrivacyLink } from './privacy/Privacy'
import Feedback from './feedback/Feedback'
import Pasture from './scene/Pasture'
import SettingsScreen from './settings/SettingsScreen'
import FriendsScreen from './friends/FriendsScreen'
import { barnApi, cleanCode, rememberBarn, savedBarn } from './friends/barnApi'
import { getSettings } from './settings/settings'
import { setMusic } from './audio/music'
import { installButtonSounds } from './audio/sfx'
import './App.css'

const FRIENDS = new Set(['join', 'host', 'barn'])
installButtonSounds() // a soft pop on every button

// where the game opens: a preview day, an invite link (?flock=CODE), the flock
// you were in before a refresh, or the title screen
function firstScreen() {
  const q = new URLSearchParams(location.search)
  if (q.has('day')) return { screen: 'daily' }
  const invite = cleanCode(q.get('flock') ?? q.get('barn')) // (?barn= is how invites looked at first)
  if (invite) {
    history.replaceState(null, '', location.pathname) // so a refresh doesn't join again
    return { screen: invite === savedBarn() ? 'barn' : 'join', code: invite }
  }
  if (savedBarn()) return { screen: 'barn' }
  return { screen: 'title' }
}

// names are letters only (A to Z), up to 20
// A name, as people really write them: letters in any language (with their
// accents), spaces, apostrophes, hyphens and periods. Nothing else is needed:
// it's only what the game calls you. Ends are trimmed when you play.
const cleanName = (value) =>
  String(value ?? '')
    .normalize('NFC')
    .replace(/[^\p{L}\p{M}' .’-]/gu, '')
    .replace(/\s+/g, ' ')
    .replace(/^[\s'.’-]+/u, '')
    .slice(0, 20)

/**
 * Join the game a friend is hosting, straight from the title: type their code
 * and you're in. `ready()` says whether you've picked a name yet (and asks).
 */
function JoinGame({ name, ready, onJoined }) {
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const join = async (e) => {
    e.preventDefault()
    if (busy || !ready()) return
    if (code.length < 4) return setError('The code is 4 letters. Ask your friend for it!')
    setBusy(true)
    setError('')
    try {
      const barn = await barnApi.join(code, name.trim())
      rememberBarn(barn.code)
      onJoined()
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }
  return (
    <form className="join-game" onSubmit={join}>
      <label htmlFor="join-code">Join a friend&apos;s game</label>
      <div className="join-game__row">
        <input
          id="join-code"
          data-knockable
          value={code}
          onChange={(e) => {
            setCode(cleanCode(e.target.value))
            setError('')
          }}
          placeholder="CODE"
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="go"
          aria-describedby="join-error"
        />
        <button data-knockable type="submit" disabled={busy}>
          {busy ? '...' : 'Join'}
        </button>
      </div>
      <p id="join-error" className="join-game__error" aria-live="polite">
        {error}
      </p>
    </form>
  )
}

/** The meadow with the panels put away: your farm, and everyone on it. */
function VisitFarm({ rank, onBack }) {
  useEffect(() => {
    setFarm({ visiting: true })
    const onKey = (e) => e.key === 'Escape' && onBack()
    window.addEventListener('keydown', onKey)
    return () => {
      setFarm({ visiting: false })
      window.removeEventListener('keydown', onKey)
    }
  }, [onBack])
  return (
    <main className="screen screen--title visit">
      <section className="visit__sign">
        <h1>
          <PixelIcon name={rank.icon} /> {rank.name}
        </h1>
        <p>{rank.next ? `Next: ${rank.next.gift}. ` : ''}Tap your sheep to pet them!</p>
        <button type="button" onClick={onBack} autoFocus>
          Back
        </button>
      </section>
    </main>
  )
}

/** For someone who's been before: hello, how the streak is doing, and this week. */
function Greeting({ name, farm, onRename }) {
  const { current, minded } = farm.streak
  const today = gameToday()
  const days = `${current} day${current === 1 ? '' : 's'}`
  const news = farm.today
    ? `${farm.today.total}/${farm.today.max} today. ${themeOn(dayAfter(today)).name} in ${untilNext()}.`
    : minded
      ? `Shep minded your fire yesterday. Play today to keep it lit!`
      : current > 0
        ? "Play today's daily to keep your fire lit."
        : 'Three new cards are waiting for you.'
  return (
    <div className="greeting">
      <p className="greeting__hello">
        <span data-knockable>Hi {name}!</span>
        <button type="button" className="greeting__rename" onClick={onRename}>
          Change name
        </button>
      </p>
      {current > 0 && (
        <p className="greeting__fire">
          <PixelIcon name="turf" /> Turf fire lit {days}
        </p>
      )}
      <p className="greeting__news">{news}</p>
      {farm.dailies > 0 && <Week day={today} waiting={!farm.today} />}
    </div>
  )
}

function TitleScreen({ name, onNameChange, onSelect }) {
  const [farm] = useState(myFarm)
  const [known, setKnown] = useState(() => !!name.trim()) // been here before: no need to ask
  const [visiting, setVisiting] = useState(false)
  const leave = useCallback(() => setVisiting(false), [])
  useEffect(() => {
    setFarm({ sheep: myFlock().sheep.filter((s) => s.owned).map((s) => s.color), level: farm.rank.level })
  }, [farm])
  const [needName, setNeedName] = useState(0) // counts tries without a name, so the message pops each time
  const inputRef = useRef(null)
  const theme = todaysTheme()
  const missing = needName > 0 && !name.trim()
  // every way into a game needs a name first
  const ready = () => {
    if (name.trim()) {
      onNameChange(name.trim())
      return true
    }
    setNeedName((n) => n + 1)
    inputRef.current?.focus()
    return false
  }
  const play = (screen) => ready() && onSelect(screen)
  if (visiting) return <VisitFarm rank={farm.rank} onBack={leave} />
  return (
    <main className="screen screen--title">
      <GearButton onClick={() => onSelect('settings')} />
      <PixelTitle text="Herd or Stray" />

      <section className="title-panel">
        {known ? (
          <Greeting
            name={name}
            farm={farm}
            onRename={() => {
              setKnown(false)
              setTimeout(() => inputRef.current?.focus())
            }}
          />
        ) : (
          <>
        <label className="title-panel__name" htmlFor="player-name">
          <span data-knockable>Your name</span>
        </label>
        <input
          id="player-name"
          ref={inputRef}
          data-knockable
          type="text"
          value={name}
          onChange={(e) => onNameChange(cleanName(e.target.value))}
          onKeyDown={(e) => e.key === 'Enter' && play('daily')}
          placeholder="What should we call you?"
          maxLength={20}
          autoComplete="nickname"
          autoCapitalize="words"
          spellCheck={false}
          aria-invalid={missing}
          aria-describedby="name-help"
          className={missing ? 'is-missing' : ''}
        />
        <p id="name-help" key={needName} className={`name-help${missing ? ' name-help--pop' : ''}`}>
          {missing ? 'Enter your name to play!' : 'Just for the game. No account needed.'}
        </p>
          </>
        )}

        <h2 className="title-panel__heading">Play</h2>
        <div className="title-panel__modes">
          <button data-knockable type="button" className={`mode-button${farm.today ? '' : ' mode-button--main'}`} onClick={() => play('daily')}>
            <span className="mode-button__name">{farm.today ? 'Daily done' : 'Daily'}</span>
            <span className="mode-button__about">
              <PixelIcon name={theme.icon} /> {farm.today ? 'See your cards' : theme.name}
            </span>
          </button>
          <button data-knockable type="button" className={`mode-button${farm.today ? ' mode-button--main' : ''}`} onClick={() => play('unlimited')}>
            <span className="mode-button__name">Unlimited</span>
            <span className="mode-button__about">Play as much as you like</span>
          </button>
        </div>

        <h2 className="title-panel__heading">With friends</h2>
        <div className="title-panel__friends">
          <JoinGame name={name} ready={ready} onJoined={() => onSelect('barn')} />
          <button data-knockable type="button" className="mode-button mode-button--small" onClick={() => play('host')}>
            <span className="mode-button__name">Host a game</span>
            <span className="mode-button__about">Get a code for 2 to 12 friends</span>
          </button>
        </div>
      </section>
      <BestDaily farm={farm} onVisit={() => setVisiting(true)} />
    </main>
  )
}

function App() {
  const [start] = useState(firstScreen)
  const [screen, setScreen] = useState(start.screen)
  const [name, setName] = useState(() => cleanName(localStorage.getItem('playerName')))
  // the how-to-play slides open with the game (unless turned off in Settings)
  const [tutorial, setTutorial] = useState(() => start.screen === 'title' && getSettings().tutorialOnStart)
  const [privacy, setPrivacy] = useState(false)
  const [feedback, setFeedback] = useState(false)

  // the music for where you are (audio/music.js): the main theme on the title
  // screen only (and its Settings), the daily's in Daily and Unlimited, the
  // party track with friends
  useEffect(() => {
    setMusic(screen === 'title' || screen === 'settings' ? 'main' : FRIENDS.has(screen) ? 'party' : 'daily')
  }, [screen])

  const handleNameChange = (value) => {
    setName(value)
    localStorage.setItem('playerName', value)
  }

  return (
    <>
      {/* the countryside stays put behind every screen */}
      <Pasture />
      {screen === 'title' && <TutorialButton onClick={() => setTutorial(true)} />}
      {screen === 'title' ? (
        <TitleScreen name={name} onNameChange={handleNameChange} onSelect={setScreen} />
      ) : screen === 'daily' || screen === 'unlimited' ? (
        <DailyScreen key={screen} mode={screen} name={name} onBack={() => setScreen('title')} onUnlimited={() => setScreen('unlimited')} />
      ) : screen === 'settings' ? (
        <SettingsScreen onBack={() => setScreen('title')} onFeedback={() => setFeedback(true)} onPrivacy={() => setPrivacy(true)} />
      ) : FRIENDS.has(screen) ? (
        <FriendsScreen key={screen} mode={screen} name={name} initialCode={start.code} onBack={() => setScreen('title')} />
      ) : null}
      {tutorial && <Tutorial onClose={() => setTutorial(false)} />}
      <PrivacyLink onOpen={() => setPrivacy(true)} />
      <VersionTag />
      {privacy && <PrivacyNotice onClose={() => setPrivacy(false)} onFeedback={() => setFeedback(true)} />}
      {feedback && <Feedback onClose={() => setFeedback(false)} />}
    </>
  )
}

export default App
