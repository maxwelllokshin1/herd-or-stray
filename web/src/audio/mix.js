// How loud each kind of sound is: the Sound switch, the Master / Music /
// Sound effects sliders in Settings, and half volume while you're playing (the
// daily, Unlimited and flock mode). The title screen plays at full volume.
import { volumeOf } from '../settings/settings'

export const IN_GAME = 0.5 // while playing, everything is at half its normal volume

let inGame = false
const listeners = new Set()

export const isInGame = () => inGame

export function setInGame(on) {
  if (on === inGame) return
  inGame = on
  listeners.forEach((l) => l())
}

/** Calls listener when the game starts or stops; returns a function that stops it. */
export function subscribeInGame(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** 0-1: how loud 'music' or 'effects' play right now. */
export const loudness = (kind) => volumeOf(kind) * (inGame ? IN_GAME : 1)
