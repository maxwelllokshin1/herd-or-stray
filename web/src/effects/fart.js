import fartUrl from '../assets/sounds/fart.mp3'
import { audio, duck, fxBus, loadSound } from '../audio/engine'

// decoded ahead of time, so the first one plays the instant it's asked for
if (audio()) loadSound(fartUrl).catch(() => {})

export function playFart() {
  const c = audio()
  if (!c) return
  loadSound(fartUrl)
    .then((buf) => {
      const source = c.createBufferSource()
      source.buffer = buf
      source.playbackRate.value = 0.94 + Math.random() * 0.12 // never quite the same one twice
      source.connect(fxBus())
      duck(buf.duration * 0.8) // the music steps back for it
      source.start()
    })
    .catch(() => {})
}
