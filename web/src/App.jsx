import { useEffect, useRef, useState } from 'react'
import GearButton from './components/GearButton'
import VersionTag from './components/VersionTag'
import PixelTitle from './components/PixelTitle'
import DailyScreen from './daily/DailyScreen'
import BestDaily from './daily/BestDaily'
import Tutorial, { TutorialButton } from './tutorial/Tutorial'
import PrivacyNotice, { PrivacyLink } from './privacy/Privacy'
import Feedback from './feedback/Feedback'
import Pasture from './scene/Pasture'
import SettingsScreen from './settings/SettingsScreen'
import FriendsScreen from './friends/FriendsScreen'
import { cleanCode, savedBarn } from './friends/barnApi'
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

function TitleScreen({ name, onNameChange, onSelect }) {
  const [needName, setNeedName] = useState(0) // counts tries without a name, so the message pops each time
  const inputRef = useRef(null)
  const missing = needName > 0 && !name.trim()
  // every way into a game needs a name first
  const play = (screen) => {
    if (!name.trim()) {
      setNeedName((n) => n + 1)
      inputRef.current?.focus()
      return
    }
    onNameChange(name.trim())
    onSelect(screen)
  }
  return (
    <main className="screen">
      <GearButton onClick={() => onSelect('settings')} />
      <PixelTitle text="Herd or Stray" />

      <section className="title-panel">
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

        <h2 className="title-panel__heading">Play</h2>
        <div className="title-panel__modes">
          <button data-knockable type="button" className="mode-button mode-button--main" onClick={() => play('daily')}>
            <span className="mode-button__name">Daily</span>
            <span className="mode-button__about">Today's 5 questions</span>
          </button>
          <button data-knockable type="button" className="mode-button" onClick={() => play('unlimited')}>
            <span className="mode-button__name">Unlimited</span>
            <span className="mode-button__about">Play as much as you like</span>
          </button>
        </div>

        <h2 className="title-panel__heading">With friends</h2>
        <div className="title-panel__friends">
          <button data-knockable type="button" className="mode-button mode-button--small" onClick={() => play('join')}>
            <span className="mode-button__name">Join flock</span>
            <span className="mode-button__about">Got a code?</span>
          </button>
          <button data-knockable type="button" className="mode-button mode-button--small" onClick={() => play('host')}>
            <span className="mode-button__name">Start flock</span>
            <span className="mode-button__about">2 to 12 friends</span>
          </button>
        </div>
      </section>
      <BestDaily />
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
        <DailyScreen key={screen} mode={screen} name={name} onBack={() => setScreen('title')} />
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
