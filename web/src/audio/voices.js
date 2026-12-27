// The animals' voices, and the shepherd's whistle.
//
// All real, recorded: assets/sounds/sheep/, dog/, wolf/ and shepherd/ (whose
// they are is in the CREDITS.md in each). A lamb is a ewe played higher.
import { audio, fxBus, loadSound, room } from './engine'

const between = (a, b) => a + Math.random() * (b - a)

// plays a sound `wait` seconds from now: `pan` -1 (left) to 1 (right), `far` 0-1 across the field
function play(buffer, { level, speed = 1, wait = 0, pan = 0, far = 0.15 }) {
  const c = audio()
  const src = c.createBufferSource()
  src.buffer = buffer
  src.playbackRate.value = speed
  const g = c.createGain()
  g.gain.value = level
  let end = g
  if (c.createStereoPanner) {
    end = c.createStereoPanner()
    end.pan.value = Math.max(-0.8, Math.min(0.8, pan))
    g.connect(end)
  }
  src.connect(g)
  end.connect(fxBus())
  const echo = c.createGain()
  echo.gain.value = far
  end.connect(echo).connect(room())
  src.start(c.currentTime + Math.max(0, wait))
}

// ---- the sheep ----

const files = import.meta.glob('../assets/sounds/{sheep,dog,wolf,shepherd}/*.mp3', { eager: true, query: '?url', import: 'default' })
const recorded = (kind) => Object.entries(files).filter(([path]) => path.includes(`/${kind}-`)).map(([, url]) => url)
const EWES = recorded('ewe')
// which recordings, how fast they're played (faster is higher: a lamb)
const FLOCK = {
  lamb: { calls: EWES, speed: 1.36 },
  ewe: { calls: EWES, speed: 1 },
  ram: { calls: recorded('ram'), speed: 0.94 },
  sad: { calls: recorded('sad'), speed: 0.95 },
}
// ready ahead of time, so the first one bleats the instant it's asked to
if (audio()) for (const url of Object.values(files)) loadSound(url).catch(() => {})

// the same sheep always has the same voice
function voiceOf(who) {
  let h = 7
  for (const ch of String(who)) h = (h * 31 + ch.charCodeAt(0)) % 997
  return { kind: h % 3 ? 'ewe' : 'lamb', call: h, tune: 0.92 + (h % 9) * 0.02 }
}

let last = null // (never the same recording twice running, unless it's the same sheep)
/**
 * A sheep bleats. `who` (a name or colour) keeps its own voice; without one it's
 * any sheep. `kind`: lamb, ewe, ram or sad. `pan`: where it's standing.
 */
export function sheepSays({ who, kind, wait = 0, level = 0.4, ...where } = {}) {
  const v = who ? voiceOf(who) : { kind: Math.random() < 0.35 ? 'lamb' : 'ewe', tune: between(0.93, 1.08) }
  const { calls, speed } = FLOCK[kind ?? v.kind]
  const fresh = calls.length > 1 ? calls.filter((url) => url !== last) : calls
  const url = v.call != null ? calls[v.call % calls.length] : fresh[Math.floor(Math.random() * fresh.length)]
  if (!url) return
  last = url
  playFile(url, { level: level * 1.6, speed: speed * v.tune * between(0.98, 1.02), wait, ...where })
}

// a recording, on time even if it's still loading (or not at all, if it's far too late)
function playFile(url, { wait = 0, ...how }) {
  const asked = audio().currentTime
  loadSound(url)
    .then((buffer) => {
      const late = audio().currentTime - asked
      if (late < wait + 0.5) play(buffer, { wait: wait - late, ...how })
    })
    .catch(() => {})
}

// ---- the sheepdog ----

const BARKS = recorded('bark')
const GROWLS = recorded('growl')
const DOG_SIZE = { deep: 0.8, usual: 1, small: 1.32 } // how fast it's played: a small dog is high
let bark = 0
/** The dog barks once (or `growl`s, and barks at the end of it). `size`: deep, usual or small. */
export function dogSays({ size = 'usual', growl = false, level = 0.55, ...where } = {}) {
  const calls = growl ? GROWLS : BARKS
  if (calls.length) playFile(calls[bark++ % calls.length], { level, speed: DOG_SIZE[size] * between(0.97, 1.03), ...where })
}

// ---- the wolf ----

const HOWLS = recorded('howl')
/** A wolf howls. `tune`: above 1 is a smaller wolf. */
export function wolfSays({ level = 0.75, tune = 1, ...where } = {}) {
  if (HOWLS.length) playFile(HOWLS[0], { level, speed: tune, far: 0.35, ...where })
}

// ---- the shepherd ----

const WHISTLES = { comeby: recorded('comeby'), stay: recorded('stay'), away: recorded('away') }
let call = 0
/** You whistle to the dog. `what`: comeby, stay or away. */
export function shepherdWhistles(what = 'comeby', { level = 0.85, ...where } = {}) {
  const calls = WHISTLES[what]
  if (calls.length) playFile(calls[call++ % calls.length], { level, speed: between(0.98, 1.02), far: 0.25, ...where })
}
