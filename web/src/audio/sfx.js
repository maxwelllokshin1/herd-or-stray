// Little sounds for the interface, made on the spot (no files): a soft pop
// when you press a button, a brighter two-note blip when you pick an option,
// and a tick for the volume sliders. They play on the Sound effects channel,
// so its slider (and Master, and the Sound switch) controls them.
import { audio, fxBus } from './engine'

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
