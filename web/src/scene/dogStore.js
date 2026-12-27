// Your sheepdog: its name, how it looks and how it barks, picked in the kennel
// (daily/Kennel.jsx) and kept on this device. Everywhere the dog turns up (the
// title's meadow, the farm, the stampede) asks here.
import { useSyncExternalStore } from 'react'
import { COATS, COLOURS, EARS, EYES, NECKS, drawDog } from './dogArt'

const KEY = 'myDog'
export const BARKS = { deep: 'Deep', usual: 'Just right', small: 'Squeaky' }
export const NAME_MAX = 12
export const SHEP = { name: 'Shep', coat: 'classic', ears: 'tipped', eyes: 'amber', neck: 'collar', colour: 'red', bark: 'usual' }
/** What there is to pick from, by part. */
export const PARTS = { coat: COATS, ears: EARS, eyes: EYES, neck: NECKS, colour: COLOURS, bark: BARKS }

/** A name for a dog: letters in any language, spaces, ' . and -. */
export const cleanDogName = (value) =>
  String(value ?? '')
    .normalize('NFC')
    .replace(/[^\p{L}\p{M}' .’-]/gu, '')
    .replace(/\s+/g, ' ')
    .replace(/^[\s'.’-]+/u, '')
    .slice(0, NAME_MAX)

// only what can be picked (whatever has been saved); the rest is Shep's
function tidy(saved) {
  const dog = { ...SHEP, name: cleanDogName(saved?.name).trim() || SHEP.name }
  for (const [part, choices] of Object.entries(PARTS)) if (Object.hasOwn(choices, saved?.[part] ?? '')) dog[part] = saved[part]
  return dog
}
function read() {
  try {
    return tidy(JSON.parse(localStorage.getItem(KEY)))
  } catch {
    return SHEP
  }
}

let dog = read()
const listeners = new Set()
const subscribe = (fn) => {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export const myDog = () => dog
export const useDog = () => useSyncExternalStore(subscribe, myDog)
export function setDog(next) {
  dog = tidy({ ...dog, ...next })
  try {
    localStorage.setItem(KEY, JSON.stringify(dog))
  } catch {
    // private browsing: it's still yours until you leave
  }
  listeners.forEach((fn) => fn())
}

const drawn = new Map() // a look -> its pictures
/** The pictures of a dog (yours, if you don't say): see drawDog(). */
export function dogArt(look = dog) {
  const key = [look.coat, look.ears, look.eyes, look.neck, look.colour].join()
  if (!drawn.has(key)) {
    if (drawn.size > 40) drawn.clear()
    drawn.set(key, drawDog(look))
  }
  return drawn.get(key)
}
