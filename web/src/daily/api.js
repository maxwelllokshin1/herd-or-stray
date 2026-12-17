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

async function call(path, body) {
  const day = previewDay()
  const init = body
    ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...body, day, playerId: playerId() }) }
    : undefined
  const qs = body ? '' : `?${new URLSearchParams({ playerId: playerId(), ...(day ? { day } : {}) })}`
  const res = await fetch(`/api/daily${path}${qs}`, init)
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || 'Could not reach the server')
  return data
}

export const getDaily = () => call('')
export const startDaily = (name) => call('/start', { name })
export const openQuestion = (position) => call('/open', { position })
export const sendAnswer = (position, text) => call('/answer', { position, text })

// ---- unlimited mode: practice rounds, as many as you like -------------------
// The round being played is remembered so a refresh picks it back up.
const ROUND_KEY = 'unlimitedRound'
const savedRound = () => Number(localStorage.getItem(ROUND_KEY)) || undefined

async function callUnlimited(path, body) {
  const round = savedRound()
  const init = body
    ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ round, ...body, playerId: playerId() }) }
    : undefined
  const qs = body ? '' : `?${new URLSearchParams({ playerId: playerId(), ...(round ? { round } : {}) })}`
  const res = await fetch(`/api/unlimited${path}${qs}`, init)
  const data = await res.json().catch(() => ({}))
  if (res.status === 404 && !body) {
    localStorage.removeItem(ROUND_KEY) // that round is gone: start fresh
    return callUnlimited('')
  }
  if (!res.ok) throw new Error(data.error || 'Could not reach the server')
  if (data.round) localStorage.setItem(ROUND_KEY, data.round)
  return data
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
