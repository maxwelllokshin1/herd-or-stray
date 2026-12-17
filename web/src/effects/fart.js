import fartUrl from '../assets/sounds/fart.mp3'
import { getSettings } from '../settings/settings'

// Web Audio instead of <audio>: once the context is unlocked by a tap it can
// play from a timer (our hold delay), which mobile Safari otherwise blocks.
const AudioContextClass = window.AudioContext || window.webkitAudioContext
let ctx = null
let buffer = null

function unlock() {
  if (!AudioContextClass) return
  if (!ctx) {
    ctx = new AudioContextClass()
    buffer = fetch(fartUrl)
      .then((res) => res.arrayBuffer())
      // callback form: older Safari doesn't return a promise here
      .then((data) => new Promise((resolve, reject) => ctx.decodeAudioData(data, resolve, reject)))
  }
  if (ctx.state === 'suspended') ctx.resume()
}

// Browsers only allow unlocking inside a user gesture; take the first one.
for (const type of ['pointerdown', 'pointerup', 'touchend', 'keydown']) {
  window.addEventListener(type, unlock, { passive: true })
}

export function playFart() {
  if (!getSettings().sound) return
  if (!ctx) {
    new Audio(fartUrl).play().catch(() => {})
    return
  }
  unlock()
  buffer
    .then((buf) => {
      const source = ctx.createBufferSource()
      source.buffer = buf
      source.connect(ctx.destination)
      source.start()
    })
    .catch(() => {})
}
