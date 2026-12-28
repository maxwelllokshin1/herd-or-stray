// The public rooms anyone can join, under "With friends" on the title screen.
// It looks again every few seconds while it's open.
import { useEffect, useState } from 'react'
import Puff from './Puff'
import { barnApi, rememberBarn } from './barnApi'
import './OpenRooms.css'

const EVERY_MS = 5000

/** `ready()`: whether you've picked a name yet (and asks). */
export default function OpenRooms({ name, ready, onJoined }) {
  const [rooms, setRooms] = useState(null) // null: still looking
  const [error, setError] = useState('')
  const [joining, setJoining] = useState(null)
  useEffect(() => {
    let gone = false
    const look = () => {
      if (document.hidden) return
      barnApi.open().then(
        (list) => !gone && setRooms(list),
        () => !gone && setRooms((was) => was ?? []),
      )
    }
    look()
    const id = setInterval(look, EVERY_MS)
    return () => {
      gone = true
      clearInterval(id)
    }
  }, [])
  const join = async (room) => {
    if (joining || !ready()) return
    setJoining(room.code)
    setError('')
    try {
      const barn = await barnApi.join(room.code, name.trim())
      rememberBarn(barn.code)
      onJoined()
    } catch (err) {
      setError(err.message)
      setJoining(null)
    }
  }
  return (
    <section className="open-rooms" aria-label="Public games">
      <p className="open-rooms__title">
        <strong>Public games</strong> <small>Anyone can join these</small>
      </p>
      {rooms?.length > 0 ? (
        <ul>
          {rooms.map((r) => (
            <li key={r.code}>
              <span className="open-rooms__flock" aria-hidden="true">
                {r.colors.slice(0, 3).map((c) => (
                  <Puff key={c} color={c} />
                ))}
              </span>
              <span className="open-rooms__about">
                <strong>{r.host}&apos;s room</strong>
                <small>
                  {r.players} of {r.most} players. {r.card ? `On question ${r.card} of ${r.cards}` : 'Waiting to start'}
                </small>
              </span>
              <button type="button" data-knockable disabled={!!joining} aria-label={`Join ${r.host}'s room`} onClick={() => join(r)}>
                {joining === r.code ? '...' : 'Join'}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="open-rooms__none">{rooms ? 'None right now. Create a room and make it public, and it shows up here.' : 'Looking over the wall...'}</p>
      )}
      <p className="join-game__error" aria-live="polite">
        {error}
      </p>
    </section>
  )
}
