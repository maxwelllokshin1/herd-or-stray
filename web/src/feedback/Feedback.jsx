// The feedback form. Messages go to our server (POST /api/feedback), which
// filters spam and forwards the rest to GitHub, where we read them. Players
// never need a GitHub account or to leave the game.
import { useEffect, useRef, useState } from 'react'
import { playerId } from '../daily/api'
import '../privacy/Privacy.css'
import './Feedback.css'

const KINDS = [
  ['idea', 'Idea'],
  ['bug', 'Bug'],
  ['question', 'Question'],
  ['other', 'Other'],
]
const MAX = 1000

export default function Feedback({ onClose }) {
  const card = useRef(null)
  const openedAt = useRef(0)
  const [kind, setKind] = useState('idea')
  const [message, setMessage] = useState('')
  const [website, setWebsite] = useState('') // hidden from people; bots fill it in
  const [state, setState] = useState('idle') // idle | busy | sent
  const [error, setError] = useState('')
  useEffect(() => {
    openedAt.current = Date.now()
    card.current?.querySelector('textarea')?.focus()
  }, [])

  const send = async (e) => {
    e.preventDefault()
    if (message.trim().length < 5) return setError('Tell us a little more.')
    setState('busy')
    setError('')
    try {
      const res = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-player-id': playerId() },
        body: JSON.stringify({ kind, message, website, elapsedMs: Date.now() - openedAt.current }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || "That didn't send. Please try again.")
      setState('sent')
    } catch (err) {
      setError(err.message || "That didn't send. Please try again.")
      setState('idle')
    }
  }

  return (
    <div className="privacy" role="dialog" aria-modal="true" aria-label="Send feedback" onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <section className="privacy__card feedback" ref={card}>
        <h2>Send feedback</h2>
        {state === 'sent' ? (
          <>
            <p className="feedback__thanks">Thanks! We read every message.</p>
            <div className="privacy__actions">
              <button type="button" onClick={onClose}>
                Close
              </button>
            </div>
          </>
        ) : (
          <form onSubmit={send}>
            <fieldset className="feedback__kinds">
              <legend>What's it about?</legend>
              {KINDS.map(([k, label]) => (
                <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}>
                  {label}
                </button>
              ))}
            </fieldset>
            <label htmlFor="feedback-message" className="feedback__label">
              Your message
            </label>
            <textarea
              id="feedback-message"
              value={message}
              onChange={(e) => setMessage(e.target.value.slice(0, MAX))}
              rows={6}
              maxLength={MAX}
              placeholder="An idea, a bug, a question..."
            />
            <p className="feedback__count">
              {message.length}/{MAX}
            </p>
            {/* a trap for bots: hidden from people and screen readers */}
            <div className="feedback__trap" aria-hidden="true">
              <label>
                Website
                <input type="text" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} name="website" />
              </label>
            </div>
            <p className="feedback__note">
              Please don't include personal details like your email, phone number or full name. Your name and player ID
              aren't sent with it.
            </p>
            {error && <p className="privacy__failed">{error}</p>}
            <div className="privacy__actions">
              <button type="submit" disabled={state === 'busy'}>
                {state === 'busy' ? 'Sending...' : 'Send'}
              </button>
              <button type="button" onClick={onClose}>
                Cancel
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  )
}
