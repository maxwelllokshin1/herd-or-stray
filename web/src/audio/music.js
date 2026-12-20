// The game's music, from assets/sounds/music/:
//
//   main-game.mp3     the title screen (and Settings, opened from it) only
//   daily.mp3         the daily and Unlimited
//   party-games.mp3   flock mode (playing with friends)
//
// One track plays at a time, on a loop. Switching fades the old one out
// completely before the new one starts: they never overlap. As loud as the
// Master and Music sliders in Settings say (half that while you're playing,
// see mix.js), off when Sound is off, paused while the tab is hidden. Browsers only allow
// sound after a tap or a key, so until then the track waits and starts on the
// first one.
import mainUrl from '../assets/sounds/music/main-game.mp3'
import dailyUrl from '../assets/sounds/music/daily.mp3'
import partyUrl from '../assets/sounds/music/party-games.mp3'
import { subscribeSettings } from '../settings/settings'
import { loudness, setInGame } from './mix'

const TRACKS = { main: mainUrl, daily: dailyUrl, party: partyUrl }
const VOLUME = 0.35 // the music at full volume (the sliders at 100%, on the title screen)
const volume = () => VOLUME * loudness('music')
const SLIDE_S = 0.15 // a slider moved: the music follows this quickly
const FADE_S = 1.2

const players = {} // track -> <audio>
if (import.meta.env.DEV) window.__music = players // (for checking by hand in the browser's console)
let wanted = null // the track that should be playing
let quiet = false // faded out on purpose (fadeOutMusic) until the track changes
let watching = false

function playerFor(track) {
  if (!players[track]) {
    const a = new Audio(TRACKS[track])
    a.loop = true
    a.preload = 'auto'
    a.volume = 0
    // on repeat: if a browser lets it reach the end anyway, start it over
    a.addEventListener('ended', () => {
      if (wanted !== track || !allowed()) return
      a.currentTime = 0
      a.play().catch(() => {})
    })
    players[track] = a
  }
  return players[track]
}

// slide an <audio>'s volume to `to` over `seconds` (pausing it at 0); resolves
// when it gets there, or when another fade on the same track takes over
const fades = new Map() // <audio> -> { timer, done }
function fadeTo(a, to, seconds = FADE_S) {
  const was = fades.get(a)
  if (was) {
    clearTimeout(was.timer)
    was.done()
  }
  return new Promise((done) => {
    const from = a.volume
    const start = performance.now()
    const step = () => {
      const f = Math.min(1, (performance.now() - start) / (seconds * 1000))
      a.volume = Math.max(0, Math.min(1, from + (to - from) * f))
      if (f < 1) {
        fades.get(a).timer = setTimeout(step, 30)
        return
      }
      if (to === 0) a.pause()
      fades.delete(a)
      done()
    }
    fades.set(a, { timer: setTimeout(step, 0), done })
  })
}

const allowed = () => volume() > 0 && !document.hidden && !quiet

const OUT_S = 0.8 // the track you've left fades out over this long, then the next one starts
let turn = 0 // each update() bumps this: an older one that's still waiting gives up

/**
 * Brings the music in line with `wanted`: anything else that's playing fades
 * out first, and only once it's silent does the wanted track start (and fade
 * in). Two tracks never play at once.
 */
async function update(fadeIn = FADE_S) {
  const mine = ++turn
  const others = Object.entries(players)
    .filter(([track, a]) => (track !== wanted || !allowed()) && !a.paused)
    .map(([, a]) => a)
  if (others.length) {
    await Promise.all(others.map((a) => fadeTo(a, 0, OUT_S)))
    if (mine !== turn) return // something changed while it faded: that update carries on
  }
  if (!wanted || !allowed()) return
  const track = wanted
  const a = playerFor(track)
  if (!a.paused) {
    fadeTo(a, volume(), fadeIn)
    return
  }
  a.volume = 0
  try {
    await a.play()
  } catch {
    waitForTap()
    return
  }
  // starting takes a moment: if you've moved on meanwhile, this track stays off
  if (mine !== turn || wanted !== track || !allowed()) {
    if (mine === turn) update(fadeIn)
    else if (wanted !== track) {
      a.pause()
      a.volume = 0
    }
    return
  }
  fadeTo(a, volume(), fadeIn)
}

let waiting = false
function waitForTap() {
  if (waiting) return
  waiting = true
  const go = () => {
    waiting = false
    for (const e of ['pointerdown', 'keydown', 'touchstart']) window.removeEventListener(e, go, true)
    update()
  }
  for (const e of ['pointerdown', 'keydown', 'touchstart']) window.addEventListener(e, go, true)
}

function watch() {
  if (watching) return
  watching = true
  subscribeSettings(() => update(SLIDE_S))
  document.addEventListener('visibilitychange', () => update())
}

/** Plays `track` (main, daily or party), crossfading from whatever was on. */
export function setMusic(track) {
  if (!TRACKS[track]) return
  watch()
  if (track !== wanted) quiet = false
  wanted = track
  setInGame(track !== 'main') // daily, Unlimited and flock mode are played at half volume
  update()
}

/** Fades the music out (the end of an Unlimited walk), until the track changes. */
export function fadeOutMusic(seconds = 4) {
  quiet = true
  for (const a of Object.values(players)) if (!a.paused) fadeTo(a, 0, seconds)
}

/** Back on after fadeOutMusic (a new Unlimited walk). */
export function resumeMusic() {
  if (!quiet) return
  quiet = false
  update()
}

// in development, an edit reloads this file: silence the old copy's tracks, or
// they'd play on with nothing left to stop them (not even the Sound switch)
if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    for (const a of Object.values(players)) {
      a.pause()
      a.removeAttribute('src')
      a.load()
    }
  })
}
