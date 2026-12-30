// Player settings, kept in this browser. Read them with useSettings() in
// components or getSettings() anywhere else.
import { useSyncExternalStore } from 'react'

const KEY = 'herdSettings'

export const NIGHT_CHOICES = [1, 3, 5, 10, 0] // 0 = keep going until you stop
export const TIME_CHOICES = [10, 15, 20, 30, 45, 60] // seconds per question (unlimited)

const DEFAULTS = {
  nights: 3,
  timeSeconds: 20,
  sound: true,
  // volume sliders, 0-100: master scales both of the others
  masterVolume: 100,
  musicVolume: 100,
  effectsVolume: 100,
  // the how-to-play slides open by themselves the first time only (tutorialSeen),
  // unless this is turned on
  tutorialOnStart: false,
  tutorialSeen: false,
  helperWords: true, // the free answer in brackets under a question
}

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    const s = { ...DEFAULTS, ...saved }
    if (saved.tutorialSeen === undefined) {
      // from before it was shown once: "Show" was the default then, not a choice
      s.tutorialOnStart = false
      s.tutorialSeen = 'tutorialOnStart' in saved || localStorage.getItem('playerName') !== null
    }
    if (!NIGHT_CHOICES.includes(s.nights)) s.nights = DEFAULTS.nights
    if (!TIME_CHOICES.includes(s.timeSeconds)) s.timeSeconds = DEFAULTS.timeSeconds
    for (const k of ['masterVolume', 'musicVolume', 'effectsVolume']) {
      const v = Number(s[k])
      s[k] = Number.isFinite(v) ? Math.max(0, Math.min(100, Math.round(v))) : DEFAULTS[k]
    }
    return s
  } catch {
    return { ...DEFAULTS }
  }
}

let current = load()
const listeners = new Set()

export const getSettings = () => current

export function updateSettings(patch) {
  current = { ...current, ...patch }
  localStorage.setItem(KEY, JSON.stringify(current))
  listeners.forEach((l) => l())
}

/** Calls listener whenever a setting changes; returns a function that stops it. */
export function subscribeSettings(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export const useSettings = () => useSyncExternalStore(subscribeSettings, getSettings)

/** How loud music or effects should be, 0-1, from the Sound switch and the sliders. */
export function volumeOf(kind, s = current) {
  if (!s.sound) return 0
  return (s.masterVolume / 100) * ((kind === 'music' ? s.musicVolume : s.effectsVolume) / 100)
}

export const nightsLabel = (n) => (n === 0 ? 'Endless' : `${n} round${n === 1 ? '' : 's'}`)
