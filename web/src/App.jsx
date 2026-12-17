import { useState } from 'react'
import GearButton from './components/GearButton'
import PixelTitle from './components/PixelTitle'
import DailyScreen from './daily/DailyScreen'
import Pasture from './scene/Pasture'
import './App.css'

const SCREENS = {
  settings: 'Settings',
  daily: 'Daily Questions',
  join: 'Join Herd',
  host: 'Start Herding',
}

function TitleScreen({ name, onNameChange, onSelect }) {
  return (
    <main className="screen">
      <GearButton onClick={() => onSelect('settings')} />
      <PixelTitle text="Herd or Stray" />

      <label className="name-field">
        <span data-knockable>Your name</span>{' '}
        <input
          data-knockable
          type="text"
          value={name}
          onChange={(e) => onNameChange(e.target.value)}
          placeholder="Enter name"
          maxLength={20}
        />
      </label>

      <nav className="menu">
        <button data-knockable type="button" onClick={() => onSelect('daily')}>
          Start Daily
        </button>
        <button data-knockable type="button" onClick={() => onSelect('join')}>
          Join Herd
        </button>
        <button data-knockable type="button" onClick={() => onSelect('host')}>
          Start Herding
        </button>
      </nav>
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
  // ?day=... (a preview link) goes straight to the daily
  const [screen, setScreen] = useState(() => (new URLSearchParams(location.search).has('day') ? 'daily' : 'title'))
  const [name, setName] = useState(() => localStorage.getItem('playerName') ?? '')

  const handleNameChange = (value) => {
    setName(value)
    localStorage.setItem('playerName', value)
  }

  return (
    <>
      {/* the countryside stays put behind every screen */}
      <Pasture />
      {screen === 'title' ? (
        <TitleScreen name={name} onNameChange={handleNameChange} onSelect={setScreen} />
      ) : screen === 'daily' ? (
        <DailyScreen name={name.trim()} onBack={() => setScreen('title')} />
      ) : (
        <PlaceholderScreen title={SCREENS[screen]} name={name.trim()} onBack={() => setScreen('title')} />
      )}
    </>
  )
}

export default App
