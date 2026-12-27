// Talks to /api/daily. The player is identified by a random id kept in this
// browser (no accounts yet), which is what limits a daily to one play.

function newId() {
  // crypto.randomUUID needs a secure origin; phones on the LAN don't have one
  const bytes = new Uint8Array(16)
  if (globalThis.crypto?.getRandomValues) crypto.getRandomValues(bytes)
  else for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256)
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

export function playerId() {
  let id = localStorage.getItem('playerId')
  if (!id) {
    id = newId()
    localStorage.setItem('playerId', id)
  }
  return id
}

// ?day=YYYY-MM-DD plays a scheduled day as a preview (only when the server allows it)
const previewDay = () => new URLSearchParams(location.search).get('day') || undefined

// The player id goes in a header, never in the address, so it doesn't end up
// in server and proxy logs.
const request = (body) => ({
  method: body ? 'POST' : 'GET',
  headers: { 'x-player-id': playerId(), ...(body && { 'content-type': 'application/json' }) },
  ...(body && { body: JSON.stringify(body) }),
})

async function call(path, body) {
  const day = previewDay()
  const qs = body || !day ? '' : `?${new URLSearchParams({ day })}`
  const res = await fetch(`/api/daily${path}${qs}`, request(body && { ...body, day }))
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || 'Could not reach the server')
  return withCards(data)
}

// a question always knows its card (an API from before the cards doesn't say:
// then each question is a card of its own)
const withCards = (d) => {
  if (Array.isArray(d.questions)) d.questions = d.questions.map((q, i, all) => ({ card: i + 1, cards: all.length, sides: 1, ...q }))
  return d
}

export const getDaily = () => call('')
export const startDaily = (name) => call('/start', { name })
export const openQuestion = (position) => call('/open', { position })
export const sendAnswer = (position, text) => call('/answer', { position, text })

// ---- unlimited mode: practice rounds, as many as you like -------------------
// The round being played is kept in memory only: leaving and coming back to
// Unlimited carries on, but loading the game again starts from the beginning.
let currentRound
const savedRound = () => currentRound
localStorage.removeItem('unlimitedRound') // left over from when rounds were saved

async function callUnlimited(path, body) {
  const round = savedRound()
  const qs = body || !round ? '' : `?${new URLSearchParams({ round })}`
  const res = await fetch(`/api/unlimited${path}${qs}`, request(body && { round, ...body }))
  const data = await res.json().catch(() => ({}))
  if (res.status === 404 && !body) {
    currentRound = undefined // that round is gone: start fresh
    return callUnlimited('')
  }
  if (!res.ok) throw new Error(data.error || 'Could not reach the server')
  if (data.round) currentRound = data.round
  return withCards(data)
}

export const unlimitedApi = {
  get: () => callUnlimited(''),
  start: (timeLimitMs) => callUnlimited('/new', { round: undefined, timeLimitMs }),
  open: (position) => callUnlimited('/open', { position }),
  answer: (position, text) => callUnlimited('/answer', { position, text }),
}

export const dailyApi = {
  get: getDaily,
  start: startDaily,
  open: openQuestion,
  answer: sendAnswer,
}
