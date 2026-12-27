// The game's sound, all through one Web Audio context:
//
//   music tracks --> music --> duck --\
//                                       +--> master --> limiter --> speakers
//   sound effects --> fx --------------/
//        \--> room (a little echo) --/
//
// The limiter only steps in when a lot happens at once, so it never crackles.
//
// Each of the three is a volume knob (a GainNode) set from Settings: the
// Master, Music and Sound effects sliders and the Sound switch. While you're
// playing (the daily, Unlimited, flock mode) master is at half. Knobs glide to
// a new level instead of jumping, so moving a slider never clicks. `duck`
// dips the music for a moment under a sound effect.
//
// Web Audio (not <audio>) because iPhones and iPads ignore an <audio>'s
// volume, and because it loops without a gap and times fades to the sample.
//
// Browsers only let sound start after a tap or a key: the context is made
// (and the music decoded) right away, and it starts on the first one.
import { getSettings, subscribeSettings } from '../settings/settings'

export const IN_GAME = 0.5 // while playing, everything is at half its normal volume
const GLIDE_S = 0.06 // how quickly a knob follows its slider

const AC = typeof window !== 'undefined' ? window.AudioContext || window.webkitAudioContext : null

let ctx = null
let master, music, ducker, fx, echo
let inGame = false
let stopWatching = null
let away = false // the tab is hidden: everything is paused

/** The audio context, made on first use (null if this browser has no Web Audio). */
export function audio() {
  if (!ctx && AC) {
    ctx = new AC()
    master = ctx.createGain()
    music = ctx.createGain()
    fx = ctx.createGain()
    ducker = ctx.createGain()
    music.connect(ducker).connect(master)
    fx.connect(master)
    const limiter = ctx.createDynamicsCompressor()
    limiter.threshold.value = -4
    limiter.knee.value = 3
    limiter.ratio.value = 20
    limiter.attack.value = 0.002
    limiter.release.value = 0.12
    const level = ctx.createGain()
    level.gain.value = 0.78 // (browsers turn a compressor up by themselves: back down)
    master.connect(limiter).connect(level).connect(ctx.destination)
    // start at the right levels, no glide
    const [m, mu, f] = levels()
    master.gain.value = m
    music.gain.value = mu
    fx.gain.value = f
    stopWatching = subscribeSettings(applyLevels)
    document.addEventListener('visibilitychange', onVisibility)
    for (const type of GESTURES) window.addEventListener(type, unlock, { capture: true, passive: true })
    // (for checking by hand in the browser's console)
    if (import.meta.env.DEV) window.__audio = { ctx, levels: () => ({ master: master.gain.value, music: music.gain.value, fx: fx.gain.value, duck: ducker.gain.value }) }
  }
  return ctx
}

/** Where the music plugs in. */
export const musicBus = () => (audio(), music)
/** Where sound effects plug in. */
export const fxBus = () => (audio(), fx)

const echoes = new Map()
/** The echo of a place, `seconds` long: noise dying away, duller as it goes. */
export function echoOf(c, seconds) {
  const key = `${seconds} ${c.sampleRate}`
  if (!echoes.has(key)) {
    const n = Math.round(c.sampleRate * seconds)
    const buf = c.createBuffer(2, n, c.sampleRate)
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch)
      let soft = 0
      for (let i = Math.round(c.sampleRate * 0.012); i < n; i++) {
        const t = i / n
        soft += (Math.random() * 2 - 1 - soft) * (0.6 - 0.5 * t)
        data[i] = soft * (1 - t) ** 3.2
      }
    }
    echoes.set(key, buf)
  }
  return echoes.get(key)
}

/** Send some of a sound effect here for a little space round it. */
export function room() {
  if (!echo) {
    echo = audio().createConvolver()
    echo.buffer = echoOf(ctx, 1.1)
    echo.connect(fx)
  }
  return echo
}

// the three knobs, from Settings: [master, music, fx]
function levels() {
  const s = getSettings()
  const on = s.sound && !away
  return [on ? (s.masterVolume / 100) * (inGame ? IN_GAME : 1) : 0, s.musicVolume / 100, s.effectsVolume / 100]
}

/** Moves a gain smoothly to `to`, starting now: no clicks, whatever it was doing. */
export function glide(param, to, seconds = GLIDE_S, at = ctx.currentTime) {
  if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(at)
  else {
    const v = param.value
    param.cancelScheduledValues(at)
    param.setValueAtTime(v, at)
  }
  // setTargetAtTime eases in like a real fader; a third of the time gets ~95% there
  param.setTargetAtTime(to, at, Math.max(0.005, seconds / 3))
}

function applyLevels() {
  if (!ctx) return
  const [m, mu, f] = levels()
  glide(master.gain, m)
  glide(music.gain, mu)
  glide(fx.gain, f)
  levelListeners.forEach((l) => l())
}

const levelListeners = new Set()
/** Calls listener when any level changes (a slider, the Sound switch, starting a game). */
export function subscribeLevels(listener) {
  levelListeners.add(listener)
  return () => levelListeners.delete(listener)
}

/** Whether music should play at all (it's stopped, not just silent, when it can't be heard). */
export function musicAudible() {
  const s = getSettings()
  return s.sound && s.masterVolume > 0 && s.musicVolume > 0
}

/** Dips the music to `to` (0-1) for a moment, so a sound effect stands out. */
export function duck(seconds = 0.5, to = 0.45) {
  if (!ctx) return
  const now = ctx.currentTime
  glide(ducker.gain, to, 0.05, now)
  ducker.gain.setTargetAtTime(1, now + seconds, 0.2)
}

/** Playing a game (half volume) or not (the title screen). */
export function setInGame(on) {
  if (on === inGame) return
  inGame = on
  if (!ctx) return
  // a slower glide: the music settles down as the game starts
  const [m] = levels()
  glide(master.gain, m, 0.8)
}

// a hidden tab: fade out, then pause everything; back: carry on, fade in
let suspendTimer = 0
function onVisibility() {
  away = document.hidden
  clearTimeout(suspendTimer)
  const [m] = levels()
  if (away) {
    glide(master.gain, 0, 0.25)
    suspendTimer = setTimeout(() => ctx.suspend().catch(() => {}), 300)
  } else {
    ctx.resume().catch(() => {})
    glide(master.gain, m, 0.6)
  }
}

const GESTURES = ['pointerdown', 'touchend', 'keydown']
const unlockListeners = new Set()
let unlocked = false
function unlock() {
  if (!ctx || away) return
  if (ctx.state !== 'running') ctx.resume().catch(() => {})
  if (!unlocked) {
    // older iPhones only really unlock once something has played in the tap
    const blip = ctx.createBufferSource()
    blip.buffer = ctx.createBuffer(1, 1, 22050)
    blip.connect(ctx.destination)
    blip.start(0)
    unlocked = true
    unlockListeners.forEach((l) => l())
  }
}
/** Calls listener once sound is allowed (the first tap or key). */
export const onUnlock = (listener) => (unlocked ? listener() : unlockListeners.add(listener))

// decoded sounds, by URL
const buffers = new Map()
/** Fetches and decodes a sound once; later calls get the same promise. */
export function loadSound(url) {
  if (!buffers.has(url)) {
    const c = audio()
    buffers.set(
      url,
      fetch(url)
        .then((res) => res.arrayBuffer())
        // callback form: older Safari doesn't return a promise here
        .then((data) => new Promise((resolve, reject) => c.decodeAudioData(data, resolve, reject))),
    )
  }
  return buffers.get(url)
}

// in development an edit reloads this file: shut the old context, or what it
// was playing would go on with nothing left to stop it
if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    ctx?.close().catch(() => {})
    stopWatching?.()
    for (const type of GESTURES) window.removeEventListener(type, unlock, { capture: true })
    document.removeEventListener('visibilitychange', onVisibility)
  })
}
