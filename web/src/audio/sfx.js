// Every sound effect in the game. The tunes are played by a little Irish band
// (band.js), made on the spot; the animals are real recordings (voices.js). They
// play on the Sound effects channel, so its slider (and Master, and the Sound
// switch) controls them.
import { air, bell, drum, harp, knock, step, tune, whistle } from './band'
import { audio, duck } from './engine'
import { myDog } from '../scene/dogStore'
import { dogSays, sheepSays, shepherdWhistles, wolfSays } from './voices'

// does nothing until the browser lets sound play (after the first tap)
const sound =
  (play) =>
  (...args) => {
    if (audio()?.state === 'running') play(...args)
  }
const wobble = () => 1 + (Math.random() - 0.5) * 0.1 // no two quite the same

// ---- buttons ----

/** Pressing a button: a soft knock on wood. */
export const tap = sound(() => knock(0, { hz: 400 * wobble(), level: 0.26 }))

/** Picking an option: two harp strings, rising. */
export const pick = sound(() => {
  harp('D5', 0, { level: 0.17, ring: 0.3 })
  harp('G5', 0.06, { level: 0.17, ring: 0.45 })
})

/** Moving a slider: the string follows `amount` (0-1). */
export const tick = sound((amount) => harp(step(amount), 0, { level: 0.15, ring: 0.2 }))

// ---- the game ----

/** 3, 2, 1 on the drum, then the whole band for Go! */
export const countdown = sound((n) => {
  if (n) {
    drum(0, { level: 0.42 })
    harp('D5', 0, { level: 0.2, ring: 0.4 })
    return
  }
  drum(0, { level: 0.5, hz: 98 })
  drum(0.13, { level: 0.35, hz: 98 })
  tune([['G4', 0], ['D5', 0.03], ['G5', 0.06], ['B5', 0.09]], { level: 0.15, ring: 0.8 })
  whistle('D6', 0.09, { from: 'G5', long: 0.28, level: 0.07 })
})

/** A hand slaps the card over: a swing, the crack as it lands (0.26s in: Cards.css), then something mysterious. */
export const slap = sound(() => {
  duck(0.9)
  const hit = 0.26
  air(0.05, { from: 300, to: 1900, seconds: hit - 0.05, level: 0.3 })
  air(hit, { from: 2600, to: 900, seconds: 0.09, level: 0.95, sudden: true, echo: 0.35 })
  air(hit, { from: 700, to: 260, seconds: 0.13, level: 0.7, sudden: true })
  knock(hit, { hz: 620, level: 0.4 })
  drum(hit, { level: 0.55, hz: 82 })
  air(hit + 0.14, { from: 1500, to: 500, seconds: 0.2, level: 0.2 })
  tune([['E5', 0.6], ['B5', 0.68], ['G5', 0.76]], { level: 0.13, ring: 0.8 })
})

/** A new card dealt: swish, pat. */
export const deal = sound(() => {
  air(0, { from: 1900, to: 550, seconds: 0.19, level: 0.26 })
  drum(0.16, { level: 0.3, hz: 105 })
  harp('G4', 0.17, { level: 0.1, ring: 0.3 })
})

/** The last 5 seconds: tick, tock, higher as it runs out. */
export const clock = sound((left) => {
  const hz = 1000 - left * 70
  knock(0, { hz, level: 0.3 })
  if (left <= 3) knock(0.13, { hz: hz * 0.78, level: 0.16 })
  if (left <= 2) drum(0, { level: 0.26 })
})

/** Your answer counts: a sheep's bell and a happy pair of strings. */
export const lockIn = sound(() => {
  bell(0, { level: 0.1 })
  tune([['D5', 0], ['G5', 0.07], ['B5', 0.14]], { level: 0.18, ring: 0.6 })
})

/** It doesn't: two dull bumps down, no hard feelings. */
export const wrong = sound(() => {
  knock(0, { hz: 260, level: 0.22 })
  harp('E4', 0, { level: 0.12, ring: 0.14 })
  knock(0.12, { hz: 195, level: 0.22 })
  harp('B3', 0.12, { level: 0.14, ring: 0.18 })
})

/** Did you mean...? A little question on the whistle. */
export const maybe = sound(() => {
  whistle('A5', 0, { long: 0.09, level: 0.07 })
  whistle('D6', 0.11, { from: 'B5', long: 0.2, level: 0.07 })
})

/** Out of time: the harp steps down and a sheep is sorry for you. */
export const timeUp = sound(() => {
  duck(1.4)
  tune([['E5', 0], ['D5', 0.15], ['B4', 0.3], ['G4', 0.45]], { level: 0.18, ring: 0.45 })
  sheepSays({ kind: 'sad', wait: 0.55, level: 0.32 })
})

/** The score climbing: up the harp, `amount` (0-1) of the way. */
export const climb = sound((amount) => harp(step(amount), 0, { level: 0.12, ring: 0.25 }))

/** The score has landed: the more points, the bigger the tune. */
export const landed = sound((points) => {
  if (!points) return
  if (points >= 90) duck(points >= 120 ? 1.5 : 0.8)
  if (points >= 120) {
    drum(0, { level: 0.45 })
    tune([['G4', 0], ['B4', 0.05], ['D5', 0.1], ['G5', 0.15], ['B5', 0.2], ['D6', 0.25], ['G6', 0.3]], { level: 0.15, ring: 1 })
    drum(0.4, { level: 0.45, hz: 98 })
    for (const [note, at, long] of [['D6', 0.4, 0.08], ['E6', 0.5, 0.08], ['G6', 0.6, 0.42]]) whistle(note, at, { long, level: 0.06 })
    for (const at of [0.6, 0.74, 0.88]) bell(at, { level: 0.06, hz: 1175 })
  } else if (points >= 90) {
    drum(0, { level: 0.4 })
    tune([['G4', 0], ['B4', 0.07], ['D5', 0.14], ['G5', 0.21], ['B5', 0.28]], { level: 0.17, ring: 0.8 })
    bell(0.28, { level: 0.08 })
  } else if (points >= 60) tune([['G4', 0], ['D5', 0.09], ['G5', 0.18]], { level: 0.18, ring: 0.6 })
  else tune([['G4', 0], ['A4', 0.09]], { level: 0.18, ring: 0.4 })
})

/** The end of the night: a bar of a jig, finished by how much (0-1) you got. */
export const finale = sound((amount) => {
  duck(2.6)
  // (a jig goes ONE-two-three FOUR-five-six)
  const beat = 0.115
  const jig = ['G5', 'B4', 'D5', 'G5', 'A5', 'B5', 'A5', 'G5', 'E5', 'D5', 'E5', 'G5']
  jig.forEach((note, i) => harp(note, i * beat, { level: i % 3 ? 0.13 : 0.18, ring: 0.4 }))
  for (let i = 0; i < 12; i += 3) {
    drum(i * beat, { level: 0.4, hz: i % 6 ? 98 : 74 })
    drum((i + 2) * beat, { level: 0.18, hz: 110 })
  }
  const end = 12 * beat
  drum(end, { level: 0.45 })
  if (amount < 0.5) return tune([['D5', end], ['G4', end + 0.12]], { level: 0.17, ring: 0.8 })
  tune([['G3', end], ['D4', end], ['G4', end + 0.03], ['B4', end + 0.06], ['D5', end + 0.09], ['G5', end + 0.12]], { level: 0.13, ring: 1 })
  if (amount < 0.7) return
  for (const [note, at] of [['B5', 6], ['A5', 7], ['G5', 8], ['A5', 9], ['B5', 10], ['D6', 11]]) whistle(note, at * beat, { long: 0.09, level: 0.05 })
  whistle('G6', end, { long: 0.6, level: 0.055 })
  sheepSays({ kind: 'lamb', wait: end + 0.35, pan: -0.5, level: 0.24 })
  sheepSays({ kind: 'ewe', wait: end + 0.6, pan: 0.5, level: 0.24 })
})

// ---- the animals ----

/** A new sheep in your flock: a lamb calls, its mother answers, and a sparkle. */
export const joined = sound(() => {
  duck(1.8)
  sheepSays({ kind: 'lamb', pan: -0.35, level: 0.36 })
  sheepSays({ kind: 'ewe', pan: 0.35, wait: 0.6, level: 0.34 })
  tune([['G5', 0.55], ['B5', 0.63], ['D6', 0.71], ['G6', 0.79]], { level: 0.13, ring: 0.9 })
  bell(0.95, { level: 0.07, hz: 1175 })
})

/** A sheep says hello. See voices.js: `who` has its own voice, `kind`, `pan`, `level`. */
export const baa = sound((sheep) => sheepSays(sheep))

/** Your sheepdog: two barks, in its own voice (dogStore.js). */
export const woof = sound((where) => {
  const size = myDog().bark
  dogSays({ size, ...where })
  dogSays({ size, ...where, wait: (where?.wait ?? 0) + 0.27 })
})

/** The barn doors: two big planks of wood meeting. */
export const doorsShut = sound(() => {
  drum(0, { level: 0.5, hz: 64 })
  knock(0, { hz: 170, level: 0.5 })
  knock(0.07, { hz: 210, level: 0.26 })
})
/** ...and open on the other place: `to` a party (a run up the harp, and a bleat) or home. */
export const doorsOpen = sound((to) => {
  knock(0, { hz: 240, level: 0.24 })
  tune(to === 'home' ? [['G5', 0.04], ['D5', 0.12], ['G4', 0.2]] : [['G4', 0.04], ['B4', 0.1], ['D5', 0.16], ['G5', 0.22]], { level: 0.13, ring: 0.6 })
  if (to === 'party') sheepSays({ kind: 'ewe', wait: 0.35, level: 0.3 })
})

/** Seeing off the wolf: a growl, then a big bark. */
export const growl = sound((where) => {
  duck(1.4)
  dogSays({ size: myDog().bark, growl: true, ...where })
})

/** The shepherd whistles to the dog. `what`: comeby (come here), stay, or away (off you go). */
export const callShep = sound((what) => shepherdWhistles(what))

/** The wolf is coming: one howls, another answers far off. */
export const howl = sound(() => {
  duck(4)
  wolfSays()
  wolfSays({ tune: 1.17, wait: 1.6, level: 0.22, pan: -0.6 })
})

// every button in the game: a knock as it's pressed (an option: two strings).
// Mark a button data-sound="none" to keep it quiet.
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
