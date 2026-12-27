// "Delete my data": in the privacy notice and in Settings. Removes everything
// the server keeps under this browser's player ID (api/src/daily/privacy.js),
// then everything the game keeps in this browser.
import { useState } from 'react'
import './Privacy.css'

// everything this browser keeps for the game
const LOCAL_KEYS = ['playerId', 'playerName', 'unlimitedGame', 'unlimitedRound', 'herdSettings', 'dailyScores', 'unlimitedBest', 'myFlock', 'myStats', 'herdBest', 'myDog', 'barnCode']

export default function DeleteData() {
  const [state, setState] = useState('idle') // idle | confirm | busy | done | failed

  const deleteData = async () => {
    setState('busy')
    try {
      const id = localStorage.getItem('playerId')
      if (id) {
        const res = await fetch('/api/player/delete', { method: 'POST', headers: { 'x-player-id': id } })
        if (!res.ok) throw new Error()
      }
      for (const k of LOCAL_KEYS) localStorage.removeItem(k)
      setState('done')
    } catch {
      setState('failed')
    }
  }

  if (state === 'done') {
    return (
      <div className="data-delete">
        <p className="privacy__done">Your data has been deleted.</p>
        <button type="button" onClick={() => location.reload()}>
          Start fresh
        </button>
      </div>
    )
  }
  if (state === 'confirm' || state === 'busy') {
    return (
      <div className="data-delete">
        <p>Delete your plays, scores, name and feedback? This can't be undone.</p>
        <button type="button" className="privacy__danger danger-button" onClick={deleteData} disabled={state === 'busy'}>
          {state === 'busy' ? 'Deleting...' : 'Yes, delete'}
        </button>
        <button type="button" onClick={() => setState('idle')} disabled={state === 'busy'}>
          Keep it
        </button>
      </div>
    )
  }
  return (
    <div className="data-delete">
      {state === 'failed' && <p className="privacy__failed">That didn't work. Please try again.</p>}
      <button type="button" className="privacy__danger danger-button" onClick={() => setState('confirm')}>
        Delete my data
      </button>
    </div>
  )
}
