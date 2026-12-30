import { useRef } from 'react'
import DeleteData from '../privacy/DeleteData'
import { tick } from '../audio/sfx'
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

// pixel icons for the sound rows, drawn on a 12 x 12 grid
const ICONS = {
  // a speaker, with 0-2 sound waves for how loud (or a cross: muted)
  speaker: (level, off) => (
    <>
      <path d="M1 4h2v4H1zM3 4h1v4H3zM4 3h1v6H4zM5 2h1v8H5z" />
      {off ? (
        <path d="M8 4h1v1H8zM9 5h1v1H9zM10 6h1v1h-1zM9 7h1v1H9zM8 8h1v1H8zM10 4h1v1h-1zM10 8h1v1h-1z" />
      ) : (
        <>
          {level > 0 && <path d="M7 5h1v2H7z" />}
          {level > 0.5 && <path d="M9 3h1v1H9zM10 4h1v4h-1zM9 8h1v1H9z" />}
        </>
      )}
    </>
  ),
  // a music note (crossed out when off)
  music: (level, off) => (
    <>
      <path d="M5 1h6v2H7v6H5V3zM9 3h2v5H9zM2 8h4v3H2zM7 7h3v3H7z" />
      {off && <path d="M1 1h1v1H1zM2 2h1v1H2zM3 3h1v1H3zM8 8h1v1H8zM9 9h1v1H9zM10 10h1v1h-1z" />}
    </>
  ),
  // a sparkle (crossed out when off)
  effects: (level, off) => (
    <>
      <path d="M5 1h2v3H5zM5 8h2v3H5zM1 5h3v2H1zM8 5h3v2H8zM4 4h4v4H4z" />
      {!off && <path d="M1 1h1v1H1zM10 1h1v1h-1zM1 10h1v1H1zM10 10h1v1h-1z" />}
      {off && <path d="M1 1h1v1H1zM2 2h1v1H2zM9 9h1v1H9zM10 10h1v1h-1z" />}
    </>
  ),
}

/**
 * One volume row: an icon that mutes (and unmutes back to where it was), the
 * slider, and how loud it is. `onPreview` makes a sound to hear the new level.
 */
function Volume({ icon, label, value, muted = value === 0, onChange, onMute, onPreview }) {
  const back = useRef(value || 100) // where unmuting goes back to
  const lastTick = useRef(-1)
  const shown = muted ? 0 : value
  return (
    <div className={`volume${muted ? ' is-muted' : ''}`}>
      <button
        type="button"
        className="volume__icon"
        data-sound="none"
        aria-label={`${muted ? 'Unmute' : 'Mute'} ${label.toLowerCase()}`}
        title={muted ? 'Unmute' : 'Mute'}
        onClick={() => {
          if (onMute) return onMute(!muted)
          if (value > 0) {
            back.current = value
            onChange(0)
          } else onChange(back.current || 100)
        }}
      >
        <svg viewBox="0 0 12 12" shapeRendering="crispEdges" aria-hidden="true">
          {ICONS[icon](shown / 100, muted)}
        </svg>
      </button>
      <label className="volume__slider">
        <span className="volume__label">{label}</span>
        <input
          type="range"
          min="0"
          max="100"
          step="1"
          value={shown}
          style={{ '--fill': `${shown}%` }}
          onChange={(e) => {
            const v = Number(e.target.value)
            if (v > 0) back.current = v
            onChange(v)
            // a tick every 10%, so you can hear it while you drag
            const step = Math.round(v / 10)
            if (onPreview && step !== lastTick.current) {
              lastTick.current = step
              onPreview(v / 100)
            }
          }}
        />
      </label>
      <span className="volume__value" aria-hidden="true">
        {muted ? 'Off' : `${value}%`}
      </span>
    </div>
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
        <h2>Sound</h2>
        <div className={`volumes${!s.sound || s.masterVolume === 0 ? ' is-silent' : ''}`}>
          <Volume
            icon="speaker"
            label="Master volume"
            value={s.masterVolume}
            muted={!s.sound || s.masterVolume === 0}
            onMute={(mute) => updateSettings(mute ? { sound: false } : { sound: true, masterVolume: s.masterVolume || 100 })}
            onChange={(masterVolume) => updateSettings({ masterVolume, sound: masterVolume > 0 ? true : s.sound })}
            onPreview={tick}
          />
          <Volume icon="music" label="Music" value={s.musicVolume} onChange={(musicVolume) => updateSettings({ musicVolume })} />
          <Volume
            icon="effects"
            label="Sound effects"
            value={s.effectsVolume}
            onChange={(effectsVolume) => updateSettings({ effectsVolume })}
            onPreview={tick}
          />
        </div>
        <p className="daily-card__small settings__note">While you play, everything is at half this volume.</p>
      </section>

      <section className="daily-card settings__card">
        <h2>General</h2>
        <Choice
          label="How-to-play on start"
          options={[true, false]}
          value={s.tutorialOnStart}
          onChange={(tutorialOnStart) => updateSettings({ tutorialOnStart })}
          format={(v) => (v ? 'Every time' : 'First time')}
        />
        <Choice
          label="Helper words"
          options={[true, false]}
          value={s.helperWords}
          onChange={(helperWords) => updateSettings({ helperWords })}
          format={(v) => (v ? 'On' : 'Off')}
        />
        <p className="daily-card__small settings__note">A helper word is the free answer in (brackets) under a question. It's worth 0 points.</p>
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

      <section className="daily-card settings__card">
        <h2>Credits</h2>
        <p className="daily-card__small">
          The sheep are real! Their baas are by{' '}
          <a className="privacy__inline-link" href="https://www.youtube.com/watch?v=zZ1PmndDZMM" target="_blank" rel="noreferrer">
            Friendly Free Sounds
          </a>
          . The sheepdog&apos;s barks are by{' '}
          <a className="privacy__inline-link" href="https://www.youtube.com/watch?v=YbkqGelPJHM" target="_blank" rel="noreferrer">
            Sound Diary
          </a>{' '}
          and the growl by{' '}
          <a className="privacy__inline-link" href="https://www.youtube.com/watch?v=gfGjNl7hAyc" target="_blank" rel="noreferrer">
            Sound Effects Arround us!!
          </a>
          . The wolf&apos;s howl is by{' '}
          <a className="privacy__inline-link" href="https://www.youtube.com/watch?v=1GAskjxb-hs" target="_blank" rel="noreferrer">
            its Rajat Srivastava
          </a>{' '}
          (Creative Commons Attribution, shortened) and the shepherd&apos;s whistles are by{' '}
          <a className="privacy__inline-link" href="https://www.youtube.com/watch?v=AxP_AFB-Tw4" target="_blank" rel="noreferrer">
            BoostSound
          </a>
        </p>
        <p className="daily-card__small">
          The weather is real too: it&apos;s what it&apos;s doing at the Cliffs of Moher. Weather data by{' '}
          <a className="privacy__inline-link" href="https://open-meteo.com/" target="_blank" rel="noreferrer">
            Open-Meteo.com
          </a>{' '}
          (<a className="privacy__inline-link" href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>, simplified).
        </p>
        <p className="daily-card__small">
          Many of the town and city answers come from{' '}
          <a className="privacy__inline-link" href="https://www.geonames.org/" target="_blank" rel="noreferrer">
            GeoNames
          </a>{' '}
          (<a className="privacy__inline-link" href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>, shortened).
        </p>
      </section>
    </main>
  )
}
