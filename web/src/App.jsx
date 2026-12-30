import { useCallback, useEffect, useRef, useState } from 'react'
import GearButton from './components/GearButton'
import PixelIcon from './components/PixelIcon'
import Folds from './components/Folds'
import WeatherSign, { WeatherNow } from './components/WeatherSign'
import VersionTag from './components/VersionTag'
import PixelTitle from './components/PixelTitle'
import DailyScreen from './daily/DailyScreen'
import BestDaily from './daily/BestDaily'
import Week from './daily/Week'
import { playedIn } from './daily/best'
import { myFarm, myFlock } from './daily/collection'
import { gameToday, themeOn, dayAfter, untilNext } from './daily/themes'
import { myDog } from './scene/dogStore'
import { paintAhead } from './scene/ahead'
import { startClimate } from './scene/climate'
import { setFarm } from './scene/farmStore'
import Tutorial, { TutorialButton } from './tutorial/Tutorial'
import PrivacyNotice, { PrivacyLink } from './privacy/Privacy'
import Feedback from './feedback/Feedback'
import Pasture from './scene/Pasture'
import VisitFarm from './scene/VisitFarm'
import Stampede from './scene/Stampede'
import BarnDoors from './scene/BarnDoors'
import { isStill } from './daily/moves'
import SettingsScreen from './settings/SettingsScreen'
import FriendsScreen from './friends/FriendsScreen'
import OpenRooms from './friends/OpenRooms'
import { barnApi, cleanCode, rememberBarn, savedBarn } from './friends/barnApi'
import { getSettings, updateSettings } from './settings/settings'
import { setMusic } from './audio/music'
import { installButtonSounds } from './audio/sfx'
import './App.css'

const FRIENDS = new Set(['join', 'host', 'barn'])
installButtonSounds() // a soft pop on every button
startClimate() // the season and the weather in Ireland, for the scenery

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
 * Join a friend's room, straight from the title: type their code and you're in. `ready()` says whether you've picked a name yet (and asks).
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
      <label htmlFor="join-code">
        <strong>Join a room</strong> <small>Type the code a friend sent you</small>
      </label>
      <div className="join-game__row">
        <input
          id="join-code"
          data-knockable
          value={code}
          onChange={(e) => {
            setCode(cleanCode(e.target.value))
            setError('')
          }}
          placeholder="ABCD"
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

/** For someone who's been before: hello, how the streak is doing, and this week. */
function Greeting({ name, farm, onRename }) {
  const { current, minded } = farm.streak
  const today = gameToday()
  const days = `${current} day${current === 1 ? '' : 's'}`
  const news = farm.today
    ? `${farm.today.total}/${farm.today.max} today. ${themeOn(dayAfter(today)).name} in ${untilNext()}.`
    : minded
      ? `${myDog().name} minded your turf fire yesterday. Play today to keep it lit!`
      : current > 0
        ? 'Play today to keep your turf fire lit.'
        : 'Three new questions are waiting for you.'
  return (
    <div className="greeting">
      <p className="greeting__hello">
        <span data-knockable>Hi {name}!</span>
        <button type="button" className="greeting__rename" onClick={onRename}>
          Change name
        </button>
      </p>
      <p className="greeting__news">
        {current > 0 && <PixelIcon name="turf" />}
        <span>
          {current > 0 && <strong>{days} in a row. </strong>}
          {news}
        </span>
      </p>
    </div>
  )
}

function TitleScreen({ name, onNameChange, onSelect }) {
  const today = gameToday()
  const theme = themeOn(today)
  const [farm] = useState(myFarm)
  const [known, setKnown] = useState(() => !!name.trim()) // been here before: no need to ask
  const [visiting, setVisiting] = useState(false)
  const [colors] = useState(() => myFlock().sheep.filter((s) => s.owned).map((s) => s.color))
  // to the farm and back, behind a stampede (or straight there, if you'd rather
  // things didn't move)
  const [trip, setTrip] = useState(null) // where it's going: 'farm' or 'title'
  const travel = useCallback((to) => (isStill() ? setVisiting(to === 'farm') : setTrip((now) => now ?? to)), [])
  const leave = useCallback(() => travel('title'), [travel])
  useEffect(() => {
    setFarm({ sheep: colors, level: farm.rank.level })
  }, [farm, colors])
  useEffect(() => {
    const id = setTimeout(paintAhead, 900, colors) // (once the title's settled)
    return () => clearTimeout(id)
  }, [colors])
  const [friends, setFriends] = useState(false) // the ways to play with them are open
  const [needName, setNeedName] = useState(0) // counts tries without a name, so the message pops each time
  const inputRef = useRef(null)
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
  const herd = trip && <Stampede key={trip} dir={trip === 'farm' ? 1 : -1} colors={colors} onCover={() => setVisiting(trip === 'farm')} onEnd={() => setTrip(null)} />
  if (visiting)
    return (
      <>
        {herd}
        <VisitFarm rank={farm.rank} sheep={colors} onBack={leave} />
      </>
    )
  return (
    <>
    {herd}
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

        <div className="title-panel__modes">
          <button data-knockable type="button" className={`mode-button mode-button--wide${farm.today ? '' : ' mode-button--main'}`} onClick={() => play('daily')}>
            <PixelIcon name={theme.icon} />
            <span>
              <span className="mode-button__name">{farm.today ? "Today's score" : 'Play the daily'}</span>
              <span className="mode-button__about">{farm.today ? 'You played today. See how you did' : `${theme.name}: 3 questions`}</span>
            </span>
          </button>
          <button data-knockable type="button" className={`mode-button${farm.today ? ' mode-button--main' : ''}`} onClick={() => play('unlimited')}>
            <span className="mode-button__name">Unlimited</span>
            <span className="mode-button__about">Random questions, by yourself</span>
          </button>
          <button data-knockable type="button" className="mode-button" aria-expanded={friends} aria-controls="with-friends" onClick={() => setFriends((v) => !v)}>
            <span className="mode-button__name">With friends</span>
            <span className="mode-button__about">Create or join a room</span>
          </button>
        </div>
        <div id="with-friends" className="title-panel__friends" hidden={!friends}>
          <p className="title-panel__note">2 to 12 players, each on their own phone. One of you creates a room, the others join it. Or hop into a public game.</p>
          <button data-knockable type="button" className="mode-button" onClick={() => play('host')}>
            <span className="mode-button__name">Create a room</span>
            <span className="mode-button__about">You get a code to send to your friends</span>
          </button>
          <JoinGame name={name} ready={ready} onJoined={() => onSelect('barn')} />
          {friends && <OpenRooms name={name} ready={ready} onJoined={() => onSelect('barn')} />}
        </div>
        <Folds
          items={[
            { id: 'week', label: `Your week: ${playedIn(today)} of 7`, body: <Week day={today} waiting={!farm.today} /> },
            { id: 'weather', label: <WeatherNow />, body: <WeatherSign /> },
          ]}
        />
      </section>
      <BestDaily farm={farm} onVisit={() => travel('farm')} />
    </main>
    </>
  )
}

function App() {
  const [start] = useState(firstScreen)
  const [screen, setScreen] = useState(start.screen)
  // from one place to another, behind the barn doors (or straight there, if
  // you'd rather things didn't move). `then` runs once they've shut
  const [doors, setDoors] = useState(null) // { to: a sign (BarnDoors.jsx), screen, then }
  const go = useCallback((screen, then) => {
    const to = FRIENDS.has(screen) ? 'party' : 'home'
    if (!isStill()) return setDoors((now) => now ?? { to, screen, then })
    setScreen(screen)
    then?.()
  }, [])
  const select = (screen) => (FRIENDS.has(screen) ? go(screen) : setScreen(screen))
  const [name, setName] = useState(() => cleanName(localStorage.getItem('playerName')))
  // the how-to-play slides open with the game the first time (or every time, if
  // that's turned on in Settings). The "?" button opens them again
  const [tutorial, setTutorial] = useState(() => start.screen === 'title' && (getSettings().tutorialOnStart || !getSettings().tutorialSeen))
  useEffect(() => {
    if (tutorial) updateSettings({ tutorialSeen: true })
  }, [tutorial])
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
        <TitleScreen name={name} onNameChange={handleNameChange} onSelect={select} />
      ) : screen === 'daily' || screen === 'unlimited' ? (
        <DailyScreen key={screen} mode={screen} name={name} onBack={() => setScreen('title')} onUnlimited={() => setScreen('unlimited')} />
      ) : screen === 'settings' ? (
        <SettingsScreen onBack={() => setScreen('title')} onFeedback={() => setFeedback(true)} onPrivacy={() => setPrivacy(true)} />
      ) : FRIENDS.has(screen) ? (
        <FriendsScreen key={screen} mode={screen} name={name} initialCode={start.code} onBack={(then) => go('title', then)} />
      ) : null}
      {doors && (
        <BarnDoors
          to={doors.to}
          onCover={() => {
            setScreen(doors.screen)
            doors.then?.()
          }}
          onEnd={() => setDoors(null)}
        />
      )}
      {tutorial && <Tutorial onClose={() => setTutorial(false)} />}
      <PrivacyLink onOpen={() => setPrivacy(true)} />
      <VersionTag />
      {privacy && <PrivacyNotice onClose={() => setPrivacy(false)} onFeedback={() => setFeedback(true)} />}
      {feedback && <Feedback onClose={() => setFeedback(false)} />}
    </>
  )
}

export default App
