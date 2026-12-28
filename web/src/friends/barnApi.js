// Talks to /api/barn (friends mode). You're known by the same random id as in
// the daily, so a refresh (or closing the tab and coming back) puts you back
// in your seat. The barn you're in is remembered here for that.
import { playerId } from '../daily/api'
import { myDog } from '../scene/dogStore'

const KEY = 'barnCode'
export const CODE_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ' // no O, I or L
export const cleanCode = (value) =>
  String(value ?? '')
    .toUpperCase()
    .split('')
    .filter((c) => CODE_LETTERS.includes(c))
    .join('')
    .slice(0, 4)

export const savedBarn = () => cleanCode(localStorage.getItem(KEY)) || null
export const rememberBarn = (code) => (code ? localStorage.setItem(KEY, code) : localStorage.removeItem(KEY))

async function call(path, body, signal) {
  const res = await fetch(`/api/barn${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { 'x-player-id': playerId(), ...(body && { 'content-type': 'application/json' }) },
    ...(body && { body: JSON.stringify(body) }),
    signal,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const err = new Error(data.error || 'Could not reach the room')
    err.status = res.status
    throw err
  }
  return data
}

export const barnApi = {
  create: (name) => call('', { name, dog: myDog() }),
  /** The barn, once it has changed from `version` (waits up to 20s). */
  get: (code, version, signal) => call(`/${code}${version == null ? '' : `?v=${version}`}`, undefined, signal),
  /** The public rooms anyone can join: [{ code, host, players, most, colors, cards, timeSeconds, card }]. */
  open: () => call('/public').then((d) => d.rooms),
  join: (code, name) => call(`/${code}/join`, { name, dog: myDog() }),
  leave: (code) => call(`/${code}/leave`, {}),
  color: (code, color) => call(`/${code}/color`, { color }),
  /** Your dog as it is now, for everyone else's phone. */
  dog: (code) => call(`/${code}/dog`, { dog: myDog() }),
  /** Send your dog to guard a player the wolf is after. */
  guard: (code, seat) => call(`/${code}/guard`, { seat }),
  options: (code, options) => call(`/${code}/options`, options),
  start: (code) => call(`/${code}/start`, {}),
  /** `side`: herd or stray (nothing for the wolf's question). */
  answer: (code, text, side) => call(`/${code}/answer`, { text, side }),
  typing: (code, text) => call(`/${code}/typing`, { text }),
  next: (code) => call(`/${code}/next`, {}),
  react: (code, side, key, emoji) => call(`/${code}/react`, { side, key, emoji }),
  again: (code) => call(`/${code}/again`, {}),
}
