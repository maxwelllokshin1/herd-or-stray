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
