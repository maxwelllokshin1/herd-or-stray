// The game's music, from assets/sounds/music/:
//
//   main-game.mp3     the title screen (and Settings, opened from it) only
//   daily.mp3         the daily and Unlimited
//   party-games.mp3   flock mode (playing with friends)
//
// One track plays at a time, looping without a gap (any silence at either end
// of the file is skipped). Switching fades the old one out completely before
// the new one comes in: they never overlap. Come back to a track within a
// couple of minutes and it carries on where it was instead of starting over.
//
// How loud: see engine.js (the Settings sliders, half while you're playing).
import mainUrl from '../assets/sounds/music/main-game.mp3'
import dailyUrl from '../assets/sounds/music/daily.mp3'
import partyUrl from '../assets/sounds/music/party-games.mp3'
import { audio, glide, loadSound, musicAudible, musicBus, setInGame, subscribeLevels } from './engine'

const TRACKS = { main: mainUrl, daily: dailyUrl, party: partyUrl }
const VOLUME = 0.35 // the music at full volume (every slider at 100%, on the title screen)
const OUT_S = 0.7 // the track you've left fades out over this long...
const GAP_S = 0.12 // ...a breath of quiet...
const IN_S = 1.6 // ...then the next one fades in (carrying on mid-song) ...
const IN_FRESH_S = 0.35 // ...or just softens its first notes (from the top)
const RESUME_WITHIN_MS = 2 * 60 * 1000

let wanted = null // the track that should be playing
let quiet = false // faded out on purpose (fadeOutMusic) until the track changes
let current = null // { name, source, gain, startAt, offset, loop }
let freeAt = 0 // (context time) when the last track will have faded out
let turn = 0 // each sync() bumps this: an older one still loading gives up
const left = {} // track -> { offset, at }: where it was when it last stopped

// the part of a track that loops: from its first sound to its last
const loops = new WeakMap()
function loopOf(buf) {
  if (!loops.has(buf)) {
    const quietBelow = 0.001 // -60 dB
    const chans = Array.from({ length: buf.numberOfChannels }, (_, i) => buf.getChannelData(i))
    const loud = (i) => chans.some((d) => Math.abs(d[i]) > quietBelow)
    let a = 0
    let b = buf.length - 1
    while (a < b && !loud(a)) a++
    while (b > a && !loud(b)) b--
    const start = a / buf.sampleRate
    const end = (b + 1) / buf.sampleRate
    loops.set(buf, end - start > 1 ? { start, end } : { start: 0, end: buf.duration })
  }
  return loops.get(buf)
}

// where in its buffer a playing track is now (seconds)
function positionOf(t, now) {
  const p = t.offset + Math.max(0, now - t.startAt)
  if (p < t.loop.end) return p
  const len = t.loop.end - t.loop.start
  return t.loop.start + ((p - t.loop.start) % len)
}

function fadeOut(seconds) {
  const c = audio()
  const t = current
  current = null
  const now = c.currentTime
  if (now >= t.startAt) left[t.name] = { offset: positionOf(t, now), at: performance.now() }
  glide(t.gain.gain, 0, seconds)
  t.source.stop(now + seconds + 0.05)
  t.source.onended = () => t.gain.disconnect()
  freeAt = Math.max(freeAt, now + seconds)
}

/** Brings what's playing in line with `wanted`. */
async function sync() {
  const mine = ++turn
  const c = audio()
  if (!c) return
  const want = wanted && !quiet && musicAudible() ? wanted : null
  if (current?.name === want) {
    glide(current.gain.gain, VOLUME, 0.3) // (in case it was on its way out)
    return
  }
  if (current) fadeOut(OUT_S)
  if (!want) return
  const buf = await loadSound(TRACKS[want])
  if (mine !== turn) return // something changed while it loaded: that sync carries on

  const loop = loopOf(buf)
  const was = left[want]
  const carryOn = was && performance.now() - was.at < RESUME_WITHIN_MS
  const offset = carryOn ? was.offset : loop.start
  const source = c.createBufferSource()
  source.buffer = buf
  source.loop = true
  source.loopStart = loop.start
  source.loopEnd = loop.end
  const gain = c.createGain()
  gain.gain.value = 0
  source.connect(gain).connect(musicBus())
  const startAt = Math.max(c.currentTime + 0.02, freeAt + GAP_S)
  source.start(startAt, offset)
  glide(gain.gain, VOLUME, carryOn ? IN_S : IN_FRESH_S, startAt)
  current = { name: want, source, gain, startAt, offset, loop }
}

let watching = false
function watch() {
  if (watching) return
  watching = true
  subscribeLevels(sync) // a slider down to 0 stops the music; back up starts it again
  // the other tracks get ready in the background, so switching is instant
  setTimeout(() => Object.values(TRACKS).forEach((url) => loadSound(url).catch(() => {})), 1500)
}

/** Plays `track` (main, daily or party), fading over from whatever was on. */
export function setMusic(track) {
  if (!TRACKS[track] || !audio()) return
  watch()
  setInGame(track !== 'main') // daily, Unlimited and flock mode are played at half volume
  if (track === wanted) return
  quiet = false
  wanted = track
  sync()
}

/** Fades the music out (the end of an Unlimited walk), until the track changes. */
export function fadeOutMusic(seconds = 4) {
  quiet = true
  turn++
  if (current) fadeOut(seconds)
}

/** Back on after fadeOutMusic (a new Unlimited walk). */
export function resumeMusic() {
  if (!quiet) return
  quiet = false
  sync()
}

// (for checking by hand in the browser's console)
if (import.meta.env.DEV) window.__music = { now: () => current && { name: current.name, gain: current.gain.gain.value } }

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    try {
      current?.source.stop()
    } catch {
      // already stopped
    }
  })
}
