import DeleteData from '../privacy/DeleteData'
import { updateSettings, useSettings } from './settings'
import './SettingsScreen.css'

// A row of pixel buttons where one is picked. Also used on the Unlimited card.
export function Choice({ label, options, value, onChange, format = String }) {
  return (
    <fieldset className="choice">
      <legend>{label}</legend>
      <div className="choice__options">
        {options.map((o) => (
          <button key={o} type="button" aria-pressed={o === value} onClick={() => onChange(o)}>
            {format(o)}
          </button>
        ))}
      </div>
    </fieldset>
  )
}

// A volume slider, 0-100%, in the game's pixel style.
function Volume({ label, value, onChange, disabled }) {
  return (
    <label className={`volume${disabled ? ' is-off' : ''}`}>
      <span className="volume__label">
        {label}
        <span className="volume__value">{disabled ? 'Off' : `${value}%`}</span>
      </span>
      <input
        type="range"
        min="0"
        max="100"
        step="5"
        value={value}
        disabled={disabled}
        style={{ '--fill': `${value}%` }}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  )
}

// Nights and time for Unlimited are picked on the Unlimited card itself.
export default function SettingsScreen({ onBack, onFeedback, onPrivacy }) {
  const s = useSettings()
  return (
    <main className="screen settings">
      <div className="daily__top">
        <button type="button" onClick={onBack}>
          Back
        </button>
        <h1 className="daily__title">Settings</h1>
      </div>

      <section className="daily-card settings__card">
        <h2>General</h2>
        <Choice
          label="Sound"
          options={[true, false]}
          value={s.sound}
          onChange={(sound) => updateSettings({ sound })}
          format={(v) => (v ? 'On' : 'Off')}
        />
        <div className="volumes">
          <Volume label="Master volume" value={s.masterVolume} disabled={!s.sound} onChange={(masterVolume) => updateSettings({ masterVolume })} />
          <Volume label="Music" value={s.musicVolume} disabled={!s.sound} onChange={(musicVolume) => updateSettings({ musicVolume })} />
          <Volume label="Sound effects" value={s.effectsVolume} disabled={!s.sound} onChange={(effectsVolume) => updateSettings({ effectsVolume })} />
          <p className="daily-card__small">While you play, sound is at half this volume.</p>
        </div>
        <Choice
          label="How-to-play on start"
          options={[true, false]}
          value={s.tutorialOnStart}
          onChange={(tutorialOnStart) => updateSettings({ tutorialOnStart })}
          format={(v) => (v ? 'Show' : 'Skip')}
        />
      </section>

      <section className="daily-card settings__card">
        <h2>Feedback</h2>
        <p className="daily-card__small">Found a bug, have an idea or a question? Tell us here.</p>
        <button type="button" onClick={onFeedback}>
          Send feedback
        </button>
      </section>

      <section className="daily-card settings__card">
        <h2>Your data</h2>
        <p className="daily-card__small">
          Deletes your plays, scores, name and feedback from our server, and everything the game keeps on this device.{' '}
          <button type="button" className="privacy__inline-link" onClick={onPrivacy}>
            Privacy notice
          </button>
        </p>
        <DeleteData />
      </section>
    </main>
  )
}
