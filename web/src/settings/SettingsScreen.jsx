import { NIGHT_CHOICES, TIME_CHOICES, nightsLabel, updateSettings, useSettings } from './settings'
import './SettingsScreen.css'

// A row of pixel buttons where one is picked.
function Choice({ label, options, value, onChange, format = String }) {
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

export default function SettingsScreen({ onBack }) {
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
        <h2>Unlimited</h2>
        <Choice
          label="Nights per game"
          options={NIGHT_CHOICES}
          value={s.nights}
          onChange={(nights) => updateSettings({ nights })}
          format={(n) => (n === 0 ? '∞' : n)}
        />
        <p className="daily-card__small">
          {s.nights === 0
            ? 'Play night after night until you stop.'
            : `${nightsLabel(s.nights)} of 5 questions. Your score adds up over the game.`}
        </p>
        <Choice
          label="Seconds per question"
          options={TIME_CHOICES}
          value={s.timeSeconds}
          onChange={(timeSeconds) => updateSettings({ timeSeconds })}
        />
        <p className="daily-card__small">The daily always gives everyone 20 seconds.</p>
      </section>

      <section className="daily-card settings__card">
        <h2>General</h2>
        <Choice
          label="Sound"
          options={[true, false]}
          value={s.sound}
          onChange={(sound) => updateSettings({ sound })}
          format={(v) => (v ? 'On' : 'Off')}
        />
        <Choice
          label="How-to-play on start"
          options={[true, false]}
          value={s.tutorialOnStart}
          onChange={(tutorialOnStart) => updateSettings({ tutorialOnStart })}
          format={(v) => (v ? 'Show' : 'Skip')}
        />
      </section>
    </main>
  )
}
