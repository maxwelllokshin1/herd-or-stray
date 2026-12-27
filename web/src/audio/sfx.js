// Little sounds for the interface, made on the spot (no files): a soft pop
// when you press a button, a brighter two-note blip when you pick an option,
// and a tick for the volume sliders. They play on the Sound effects channel,
// so its slider (and Master, and the Sound switch) controls them.
//
// The game's own sounds are further down: the countdown, the card flipping, the
// clock running low, a guess landing or not, points climbing, and the end.
import { audio, duck, fxBus } from './engine'

// one short note: a sine (with a little triangle for body) that slides from
// `from` to `to` Hz, rising in `attack` and dying away over `decay` seconds
function note(c, at, { from, to = from, attack = 0.004, decay = 0.09, level = 0.22 }) {
  const out = c.createGain()
  out.gain.setValueAtTime(0, at)
  out.gain.linearRampToValueAtTime(level, at + attack)
  out.gain.setTargetAtTime(0, at + attack, decay / 4)
  out.connect(fxBus())
  for (const [type, mix] of [
    ['sine', 1],
    ['triangle', 0.25],
  ]) {
    const osc = c.createOscillator()
    osc.type = type
    osc.frequency.setValueAtTime(from, at)
    osc.frequency.exponentialRampToValueAtTime(to, at + attack + decay * 0.6)
    const g = c.createGain()
    g.gain.value = mix
    osc.connect(g).connect(out)
    osc.start(at)
    osc.stop(at + attack + decay * 1.5)
  }
}

const ready = () => {
  const c = audio()
  return c && c.state === 'running' ? c : null
}
const wobble = () => 1 + (Math.random() - 0.5) * 0.06 // no two presses sound quite the same

/** A soft pop: pressing a button. */
export function tap() {
  const c = ready()
  if (c) note(c, c.currentTime, { from: 520 * wobble(), to: 360, decay: 0.08, level: 0.2 })
}

/** Two quick rising notes: picking an option. */
export function pick() {
  const c = ready()
  if (!c) return
  const t = c.currentTime
  note(c, t, { from: 660, decay: 0.06, level: 0.16 })
  note(c, t + 0.06, { from: 990, decay: 0.12, level: 0.16 })
}

/** A tick whose pitch follows `amount` (0-1): moving a slider. */
export function tick(amount) {
  const c = ready()
  if (c) note(c, c.currentTime, { from: 380 + amount * 520, decay: 0.05, level: 0.14 })
}

// ---- the game ----

// notes by name, so the tunes below can be read
const HZ = { C4: 262, Eb4: 311, E4: 330, G4: 392, A4: 440, C5: 523, Eb5: 622, E5: 659, G5: 784, A5: 880, C6: 1047, E6: 1319, G6: 1568 }

// a little tune: [note, when (seconds)] pairs
function tune(notes, { decay = 0.16, level = 0.16 } = {}) {
  const c = ready()
  if (!c) return
  for (const [name, at] of notes) note(c, c.currentTime + at, { from: HZ[name], decay, level })
}

// a breath of air: noise through a filter that sweeps from one pitch to another
let hiss = null
function whoosh(c, at, { from, to, seconds, level = 0.3 }) {
  if (hiss?.sampleRate !== c.sampleRate) {
    hiss = c.createBuffer(1, c.sampleRate, c.sampleRate)
    const data = hiss.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  }
  const src = c.createBufferSource()
  src.buffer = hiss
  const band = c.createBiquadFilter()
  band.type = 'bandpass'
  band.Q.value = 1.4
  band.frequency.setValueAtTime(from, at)
  band.frequency.exponentialRampToValueAtTime(to, at + seconds)
  const g = c.createGain()
  g.gain.setValueAtTime(0, at)
  g.gain.linearRampToValueAtTime(level, at + seconds * 0.4)
  g.gain.linearRampToValueAtTime(0, at + seconds)
  src.connect(band).connect(g).connect(fxBus())
  src.start(at)
  src.stop(at + seconds)
}

/** 3, 2, 1 (the same beep), then a higher one for Go! */
export const countdown = (n) => tune(n ? [['A4', 0]] : [['A5', 0], ['E6', 0.07]], { decay: n ? 0.12 : 0.25 })

/** The card turning over: air going up, then a mysterious little landing. */
export function flip() {
  const c = ready()
  if (!c) return
  duck(0.8)
  whoosh(c, c.currentTime, { from: 350, to: 2600, seconds: 0.5 })
  note(c, c.currentTime + 0.5, { from: 190, to: 90, decay: 0.14, level: 0.3 })
  for (const [i, name] of ['C5', 'Eb5', 'G5'].entries()) note(c, c.currentTime + 0.56 + i * 0.07, { from: HZ[name], decay: 0.2, level: 0.12 })
}

/** A new card dealt. */
export function deal() {
  const c = ready()
  if (!c) return
  whoosh(c, c.currentTime, { from: 1800, to: 500, seconds: 0.2, level: 0.22 })
  note(c, c.currentTime + 0.16, { from: 240, to: 120, decay: 0.1, level: 0.24 })
}

/** The last 5 seconds: a tick each, higher as it runs out. */
export function clock(left) {
  const c = ready()
  if (c) note(c, c.currentTime, { from: 980 - left * 90, to: 700 - left * 60, attack: 0.002, decay: 0.05, level: 0.2 })
}

/** Your answer counts. */
export const lockIn = () => tune([['G5', 0], ['C6', 0.08]], { decay: 0.2, level: 0.18 })

/** It doesn't: try again. */
export function wrong() {
  const c = ready()
  if (!c) return
  note(c, c.currentTime, { from: 210, to: 170, decay: 0.1, level: 0.24 })
  note(c, c.currentTime + 0.11, { from: 165, to: 120, decay: 0.16, level: 0.24 })
}

/** Did you mean...? */
export const maybe = () => tune([['E5', 0], ['A5', 0.1]], { decay: 0.14 })

/** Out of time: a sad slide down. */
export function timeUp() {
  const c = ready()
  if (!c) return
  duck(1)
  for (const [i, hz] of [392, 370, 349].entries()) note(c, c.currentTime + i * 0.17, { from: hz, to: hz * 0.94, decay: 0.2, level: 0.18 })
  note(c, c.currentTime + 0.51, { from: 330, to: 160, decay: 0.6, level: 0.2 })
}

/** The score climbing: `amount` (0-1) of the way to the most it could be. */
export function climb(amount) {
  const c = ready()
  if (c) note(c, c.currentTime, { from: 420 + amount * 700, decay: 0.04, level: 0.09 })
}

/** The score has landed: the more points, the bigger the tune. */
export function landed(points) {
  if (!points) return
  if (points >= 90) duck(points >= 120 ? 1.2 : 0.7)
  if (points >= 120) tune([['C5', 0], ['E5', 0.08], ['G5', 0.16], ['C6', 0.24], ['E6', 0.32], ['G6', 0.44], ['C6', 0.44]], { decay: 0.32, level: 0.15 })
  else if (points >= 90) tune([['C5', 0], ['E5', 0.09], ['G5', 0.18], ['C6', 0.27]], { decay: 0.24 })
  else if (points >= 60) tune([['C5', 0], ['G5', 0.1]], { decay: 0.2 })
  else tune([['E4', 0]], { decay: 0.18 })
}

/** The end of the night, by how much (0-1) of the most points you got. */
export function finale(amount) {
  duck(2)
  const start = [['C5', 0], ['C5', 0.14], ['C5', 0.21], ['E5', 0.3], ['G5', 0.46]]
  const end = amount >= 0.7 ? [['E5', 0.6], ['G5', 0.72], ['C6', 0.86], ['E6', 0.86], ['G6', 0.86]] : amount >= 0.5 ? [['C6', 0.62], ['E5', 0.62]] : []
  tune([...start, ...end], { decay: 0.36, level: 0.15 })
}

/** A new sheep in your flock: two bleats and a sparkle. */
export function joined() {
  const c = ready()
  if (!c) return
  duck(1.2)
  for (const at of [0, 0.2]) for (let i = 0; i < 4; i++) note(c, c.currentTime + at + i * 0.035, { from: 520 - i * 14, to: 480 - i * 14, decay: 0.05, level: 0.16 })
  tune([['G5', 0.45], ['C6', 0.53], ['E6', 0.61], ['G6', 0.69]], { decay: 0.3, level: 0.13 })
}

/** A sheep says hello: a wobbly bleat through the nose, higher or lower each time. */
export function baa() {
  const c = ready()
  if (!c) return
  const at = c.currentTime
  const hz = 300 + Math.random() * 130
  const osc = c.createOscillator()
  osc.type = 'sawtooth'
  osc.frequency.setValueAtTime(hz * 1.08, at)
  osc.frequency.linearRampToValueAtTime(hz * 0.88, at + 0.55)
  const shake = c.createOscillator()
  shake.frequency.value = 9
  const depth = c.createGain()
  depth.gain.value = 0.09
  const nose = c.createBiquadFilter()
  nose.type = 'bandpass'
  nose.frequency.value = 1100
  nose.Q.value = 1.1
  const g = c.createGain()
  g.gain.setValueAtTime(0, at)
  g.gain.linearRampToValueAtTime(0.16, at + 0.05)
  g.gain.setValueAtTime(0.16, at + 0.35)
  g.gain.linearRampToValueAtTime(0, at + 0.55)
  shake.connect(depth).connect(g.gain)
  osc.connect(nose).connect(g).connect(fxBus())
  for (const o of [osc, shake]) {
    o.start(at)
    o.stop(at + 0.55)
  }
}

/** The sheepdog: two short barks. */
export function woof() {
  const c = ready()
  if (!c) return
  for (const at of [0, 0.17]) {
    note(c, c.currentTime + at, { from: 420, to: 170, attack: 0.008, decay: 0.1, level: 0.24 })
    whoosh(c, c.currentTime + at, { from: 1300, to: 500, seconds: 0.09, level: 0.16 })
  }
}

/** The wolf is coming. */
export function howl() {
  const c = ready()
  if (!c) return
  duck(2)
  note(c, c.currentTime, { from: 240, to: 520, attack: 0.25, decay: 0.5, level: 0.2 })
  note(c, c.currentTime + 0.6, { from: 520, to: 300, attack: 0.05, decay: 1, level: 0.2 })
}

// every button in the game: a pop as it's pressed (an option: the two-note
// blip). Mark a button data-sound="none" to keep it quiet.
let installed = false
export function installButtonSounds() {
  if (installed || typeof document === 'undefined') return
  installed = true
  const play = (el) => {
    const button = el?.closest?.('button')
    if (!button || button.disabled || button.dataset.sound === 'none') return
    if (button.hasAttribute('aria-pressed')) pick()
    else tap()
  }
  document.addEventListener('pointerdown', (e) => e.button === 0 && play(e.target), true)
  document.addEventListener('keydown', (e) => (e.key === 'Enter' || e.key === ' ') && !e.repeat && play(e.target), true)
}
