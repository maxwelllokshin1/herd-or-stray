import { useRef, useState } from 'react'
import GearButton from './components/GearButton'
import VersionTag from './components/VersionTag'
import PixelTitle from './components/PixelTitle'
import DailyScreen from './daily/DailyScreen'
import Tutorial, { TutorialButton } from './tutorial/Tutorial'
import PrivacyNotice, { PrivacyLink } from './privacy/Privacy'
import Feedback from './feedback/Feedback'
import Pasture from './scene/Pasture'
import SettingsScreen from './settings/SettingsScreen'
import { getSettings } from './settings/settings'
import './App.css'

const SCREENS = {
  join: 'Join Herd',
  host: 'Start Herding',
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
            <span className="mode-button__name">Join a herd</span>
            <span className="mode-button__about">Coming soon</span>
          </button>
          <button data-knockable type="button" className="mode-button mode-button--small" onClick={() => play('host')}>
            <span className="mode-button__name">Start a herd</span>
            <span className="mode-button__about">Coming soon</span>
          </button>
        </div>
      </section>
    </main>
  )
}

function PlaceholderScreen({ title, name, onBack }) {
  return (
    <main className="screen">
      <h1 className="panel-text">{title}</h1>
      <p className="panel-text">Coming soon{name ? `, ${name}` : ''}!</p>
      <button type="button" onClick={onBack}>
        Back
      </button>
    </main>
  )
}

function App() {
  // ?day=... (a preview link) goes straight to the daily, name or not
  const [screen, setScreen] = useState(() => (new URLSearchParams(location.search).has('day') ? 'daily' : 'title'))
  const [name, setName] = useState(() => cleanName(localStorage.getItem('playerName')))
  // the how-to-play slides open with the game (unless turned off in Settings)
  const [tutorial, setTutorial] = useState(() => getSettings().tutorialOnStart)
  const [privacy, setPrivacy] = useState(false)
  const [feedback, setFeedback] = useState(false)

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
      ) : (
        <PlaceholderScreen title={SCREENS[screen]} name={name} onBack={() => setScreen('title')} />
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
