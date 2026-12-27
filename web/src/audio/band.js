// The little Irish band every game sound is played on: a harp, a tin whistle,
// a bodhrán (the hand drum), a knock on a wooden gate and a sheep's bell. All
// made on the spot, no files.
//
// The three music tracks all share the notes G A B D E, so every tune here
// sticks to those and sounds right over any of them.
import { audio, fxBus, room } from './engine'

const HZ = { G2: 98, D3: 146.83, G3: 196, A3: 220, B3: 246.94, D4: 293.66, E4: 329.63, G4: 392, A4: 440, B4: 493.88, D5: 587.33, E5: 659.26, G5: 783.99, A5: 880, B5: 987.77, D6: 1174.66, E6: 1318.51, G6: 1567.98 }
const SCALE = ['G4', 'A4', 'B4', 'D5', 'E5', 'G5', 'A5', 'B5', 'D6', 'E6', 'G6']
/** The note `amount` (0-1) of the way up the scale. */
export const step = (amount) => SCALE[Math.round(Math.max(0, Math.min(1, amount)) * (SCALE.length - 1))]

const LONGEST = 1.6

// to the speakers, with a little of it (`echo`) round the room
function out(level, echo = 0.18) {
  const c = audio()
  const g = c.createGain()
  g.gain.value = level
  g.connect(fxBus())
  if (echo) {
    const e = c.createGain()
    e.gain.value = echo
    g.connect(e).connect(room())
  }
  return g
}

// noise, made once
let hiss = null
function noise(c) {
  if (hiss?.sampleRate !== c.sampleRate) {
    hiss = c.createBuffer(1, c.sampleRate, c.sampleRate)
    const data = hiss.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  }
  return hiss
}

// a real plucked string: a burst of noise going round and round a loop as long
// as the note's wave, a little softer and duller each time
const strings = new Map()
function string(c, name) {
  const key = name + c.sampleRate
  if (strings.has(key)) return strings.get(key)
  const rate = c.sampleRate
  const size = Math.round(rate / HZ[name] - 0.5)
  const loop = new Float32Array(size)
  let soft = 0
  for (let pass = 0; pass < 2; pass++) for (let i = 0; i < size; i++) loop[i] = soft += ((pass ? loop[i] : Math.random() * 2 - 1) - soft) * 0.55
  const mean = loop.reduce((a, b) => a + b, 0) / size
  const n = Math.round(rate * LONGEST)
  const buf = c.createBuffer(1, n, rate)
  const data = buf.getChannelData(0)
  const keep = 0.001 ** (size / (rate * Math.min(2.4, 700 / HZ[name] + 0.7))) // (low strings ring longer)
  let peak = 0
  for (let i = 0, at = 0; i < n; i++) {
    const next = (at + 1) % size
    const v = loop[at]
    data[i] = v - mean
    loop[at] = mean + ((v + loop[next]) / 2 - mean) * keep
    at = next
    peak = Math.max(peak, Math.abs(data[i]))
  }
  for (let i = 0; i < n; i++) data[i] *= Math.min(1, i / 40, (n - i) / 2000) / peak
  const made = { buf, speed: (HZ[name] * (size + 0.5)) / rate }
  strings.set(key, made)
  return made
}

/** A harp string, `wait` seconds from now, ringing for about `ring` seconds. */
export function harp(name, wait = 0, { level = 0.2, ring = 0.7, bend = 1 } = {}) {
  const c = audio()
  const at = c.currentTime + wait
  const { buf, speed } = string(c, name)
  const src = c.createBufferSource()
  src.buffer = buf
  src.playbackRate.value = speed * bend
  // the soundbox under the strings: rounder than the bare string
  const box = c.createBiquadFilter()
  box.type = 'peaking'
  box.frequency.value = 420
  box.gain.value = 4
  const g = c.createGain()
  g.gain.setValueAtTime(1, at)
  g.gain.setTargetAtTime(0, at + ring * 0.5, ring / 5)
  src.connect(box).connect(g).connect(out(level * 1.8, 0.25))
  src.start(at)
  src.stop(at + Math.min(LONGEST, ring * 1.6))
}

/** Several harp strings: [note, when] pairs. */
export const tune = (notes, opts) => notes.forEach(([name, at]) => harp(name, at, opts))

/** The bodhrán: a deep skin thump, with the stick's slap on top. */
export function drum(wait = 0, { level = 0.4, hz = 78 } = {}) {
  const c = audio()
  const at = c.currentTime + wait
  const g = out(level * 0.6, 0.12)
  // (the upper two are what a phone's little speaker can play)
  for (const [mult, mix, ring] of [[1.2, 1, 0.08], [1.9, 0.6, 0.055], [2.8, 0.45, 0.035]]) {
    const o = c.createOscillator()
    o.frequency.setValueAtTime(hz * mult * 1.7, at)
    o.frequency.exponentialRampToValueAtTime(hz * mult, at + 0.05)
    const e = c.createGain()
    e.gain.setValueAtTime(0, at)
    e.gain.linearRampToValueAtTime(mix, at + 0.003)
    e.gain.setTargetAtTime(0, at + 0.006, ring)
    o.connect(e).connect(g)
    o.start(at)
    o.stop(at + ring * 8)
  }
  air(wait, { from: 1500, to: 700, seconds: 0.03, level: level * 0.5, echo: 0, sudden: true })
}

/** A knuckle on a wooden gate. */
export function knock(wait = 0, { level = 0.3, hz = 420 } = {}) {
  const c = audio()
  const at = c.currentTime + wait
  const g = out(level * 1.8, 0.08)
  for (const [mult, mix, ring] of [[1, 1, 0.022], [2.57, 0.4, 0.011], [4.3, 0.16, 0.006]]) {
    const o = c.createOscillator()
    o.frequency.setValueAtTime(hz * mult * 1.12, at)
    o.frequency.exponentialRampToValueAtTime(hz * mult, at + 0.012)
    const e = c.createGain()
    e.gain.setValueAtTime(0, at)
    e.gain.linearRampToValueAtTime(mix, at + 0.0015)
    e.gain.setTargetAtTime(0, at + 0.002, ring)
    o.connect(e).connect(g)
    o.start(at)
    o.stop(at + ring * 9)
  }
}

/** The bell round a sheep's neck: a dull copper clonk. */
export function bell(wait = 0, { level = 0.12, hz = 784 } = {}) {
  const c = audio()
  const at = c.currentTime + wait
  const g = out(level, 0.3)
  for (const [mult, mix, ring] of [[1, 1, 0.16], [1.51, 0.6, 0.11], [2.66, 0.45, 0.07], [4.12, 0.25, 0.035]]) {
    const o = c.createOscillator()
    o.type = mult === 1 ? 'triangle' : 'sine'
    o.frequency.value = hz * mult
    const e = c.createGain()
    e.gain.setValueAtTime(0, at)
    e.gain.linearRampToValueAtTime(mix, at + 0.002)
    e.gain.setTargetAtTime(0, at + 0.004, ring)
    o.connect(e).connect(g)
    o.start(at)
    o.stop(at + ring * 8)
  }
}

/** The tin whistle: blows `name` for `long` seconds, sliding from `from` if given. */
export function whistle(name, wait = 0, { level = 0.09, long = 0.16, from, to } = {}) {
  const c = audio()
  const at = c.currentTime + wait
  const g = out(1, 0.35)
  const e = c.createGain()
  e.gain.setValueAtTime(0, at)
  e.gain.linearRampToValueAtTime(level * 1.3, at + 0.018)
  e.gain.setValueAtTime(level * 1.3, at + long * 0.75)
  e.gain.linearRampToValueAtTime(0, at + long + 0.05)
  e.connect(g)
  const shake = c.createOscillator()
  shake.frequency.value = 5.5
  const depth = c.createGain()
  depth.gain.setValueAtTime(0, at)
  depth.gain.linearRampToValueAtTime(long > 0.25 ? 14 : 0, at + 0.3) // (cents)
  shake.connect(depth)
  for (const [mult, mix] of [[1, 1], [2, 0.22], [3, 0.07]]) {
    const o = c.createOscillator()
    const hz = HZ[name] * mult
    o.frequency.setValueAtTime(from ? HZ[from] * mult : hz * 0.97, at)
    o.frequency.exponentialRampToValueAtTime(hz, at + (from ? long * 0.6 : 0.025))
    if (to) o.frequency.exponentialRampToValueAtTime(HZ[to] * mult, at + long)
    depth.connect(o.detune)
    const m = c.createGain()
    m.gain.value = mix
    o.connect(m).connect(e)
    o.start(at)
    o.stop(at + long + 0.06)
  }
  shake.start(at)
  shake.stop(at + long + 0.06)
  air(wait, { from: HZ[name] * 2, to: HZ[name] * 2.1, seconds: long, level: level * 0.35, echo: 0 }) // breath
}

/** Air: a gust sweeping `from` one pitch `to` another (`sudden`: all at once, a slap). */
export function air(wait = 0, { from, to, seconds, level = 0.3, echo = 0.1, sudden = false }) {
  const c = audio()
  const at = c.currentTime + wait
  const src = c.createBufferSource()
  src.buffer = noise(c)
  src.loop = true
  const band = c.createBiquadFilter()
  band.type = 'bandpass'
  band.Q.value = 1.2
  band.frequency.setValueAtTime(from, at)
  band.frequency.exponentialRampToValueAtTime(to, at + seconds)
  const e = c.createGain()
  e.gain.setValueAtTime(0, at)
  e.gain.linearRampToValueAtTime(1, at + (sudden ? 0.001 : seconds * 0.4))
  e.gain.linearRampToValueAtTime(0, at + seconds)
  src.connect(band).connect(e).connect(out(level, echo))
  src.start(at, Math.random() * 0.5)
  src.stop(at + seconds)
}
