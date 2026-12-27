// Where a new player came from, told to the server once (the stats page counts
// them: api/src/ops/arrivals.js). Only a device on its very first visit sends
// it: the ?ref= tag of the link (a friends invite counts as 'invite') and the
// site that linked here. The ?ref= is then taken off the address, so it isn't
// passed on when the page is shared again.
//
// Imported first thing in main.jsx: it has to look before anything makes this
// device its player id.
const isNew = !localStorage.getItem('playerId')
const params = new URLSearchParams(location.search)
const source = params.get('ref') || (params.get('flock') ? 'invite' : '')
const referrer = document.referrer

if (params.has('ref')) {
  params.delete('ref')
  const rest = params.toString()
  history.replaceState(history.state, '', `${location.pathname}${rest ? `?${rest}` : ''}${location.hash}`)
}

/** Sends it (new devices only), with the player id the game has just made. */
export function sayHello(playerId) {
  if (!isNew) return
  fetch('/api/player/hello', {
    method: 'POST',
    headers: { 'x-player-id': playerId(), 'content-type': 'application/json' },
    body: JSON.stringify({ source, referrer }),
  }).catch(() => {}) // only for the stats
}
