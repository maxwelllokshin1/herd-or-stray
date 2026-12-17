// The privacy notice: a short line in the bottom-left corner of every screen,
// and the full notice (with "Delete my data") when it's opened.
//
// Keep this in step with what the game really does. What's stored is in
// api/src/schema.sql; nothing is sent to anyone else; deleting is
// api/src/daily/privacy.js.
import { useEffect, useRef, useState } from 'react'
import './Privacy.css'

const UPDATED = 'December 17, 2026'
const CONTACT = 'https://github.com/maxwelllokshin1/herd-or-stray/issues'

// everything this browser keeps for the game
const LOCAL_KEYS = ['playerId', 'playerName', 'unlimitedGame', 'unlimitedRound', 'herdSettings']

export function PrivacyLink({ onOpen }) {
  return (
    <p className="privacy-line">
      We save your name and answers to run the game and improve its answers.{' '}
      <button type="button" className="privacy-line__link" onClick={onOpen}>
        Privacy
      </button>
    </p>
  )
}

export default function PrivacyNotice({ onClose }) {
  const card = useRef(null)
  const [deleting, setDeleting] = useState('idle') // idle | confirm | busy | done | failed
  useEffect(() => card.current?.focus(), [])

  const deleteData = async () => {
    setDeleting('busy')
    try {
      const id = localStorage.getItem('playerId')
      if (id) {
        const res = await fetch('/api/player/delete', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ playerId: id }),
        })
        if (!res.ok) throw new Error()
      }
      for (const k of LOCAL_KEYS) localStorage.removeItem(k)
      setDeleting('done')
    } catch {
      setDeleting('failed')
    }
  }

  return (
    <div className="privacy" role="dialog" aria-modal="true" aria-label="Privacy notice" onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <section className="privacy__card" ref={card} tabIndex={-1}>
        <h2>Privacy notice</h2>
        <p className="privacy__updated">Last updated {UPDATED}</p>

        <h3>What we collect</h3>
        <ul>
          <li>
            <strong>A player ID.</strong> The first time you play, your browser makes a random ID and keeps it on this
            device. It isn't linked to an email, account, phone number or anything else about you. It's how the game knows
            you've already played today.
          </li>
          <li>
            <strong>The name you enter,</strong> saved with your daily plays. It's only what the game calls you: it can
            be a nickname, and it doesn't need to be your real name.
          </li>
          <li>
            <strong>Your answers:</strong> what you typed, which listed answer it counted as, your score, and when you
            opened and answered each question. Daily guesses that don't count are saved with your play. Unlimited guesses
            that don't count are saved on their own, with no ID or name.
          </li>
          <li>
            <strong>Settings</strong> such as sound and timer length, kept only on your device.
          </li>
        </ul>
        <p>
          We don't ask for your email or location, don't use cookies or ads, and don't track you across other sites.
        </p>

        <h3>How we use it</h3>
        <ul>
          <li>To run the game: score your answers, keep your place, and stop a daily from being played twice.</li>
          <li>
            To improve the answers. Every answer you give, daily or unlimited, adds to the count of how many people gave
            that answer, and future scores are based on those counts. Daily answers are added once the day ends;
            unlimited answers are added straight away.
          </li>
          <li>
            To keep the questions going on their own: the game picks each day's questions automatically, and guesses that
            weren't on the list help us add new answers and catch misspellings by hand.
          </li>
        </ul>

        <h3>Who we share it with</h3>
        <p>
          We never sell your data or share it for advertising, and your answers are not sent to any AI service. It is only
          handled by:
        </p>
        <ul>
          <li>
            <strong>The services that host the game,</strong> which carry its traffic and store its database for us.
          </li>
          <li>Anyone the law requires us to share it with.</li>
        </ul>

        <h3>How long we keep it</h3>
        <p>
          We keep your plays until you delete them. Your settings stay on your device until you clear your browser data.
        </p>

        <h3>Your choices</h3>
        <p>
          You can delete everything saved under your player ID at any time with the button below: your plays, name,
          answers, wrong guesses and unlimited games, and this device's saved name, settings and ID. Answers already added
          to an answer's count stay only as part of that number, with nothing tying them to you. You can also ask us
          questions or for a copy of your data through{' '}
          <a href={CONTACT} target="_blank" rel="noreferrer">
            our project page
          </a>
          .
        </p>

        <h3>Children</h3>
        <p>This game isn't directed at children under 13, and we don't knowingly collect data from them.</p>

        <h3>Keeping it safe</h3>
        <p>
          The game is served over an encrypted connection (HTTPS) and its database isn't open to the public. No system is
          perfectly secure, so please don't type personal details into your name or answers.
        </p>

        <h3>Changes</h3>
        <p>If this notice changes, we'll update the date at the top.</p>

        <div className="privacy__actions">
          {deleting === 'done' ? (
            <p className="privacy__done">Your data has been deleted.</p>
          ) : deleting === 'confirm' || deleting === 'busy' ? (
            <>
              <p>Delete all your plays and scores? This can't be undone.</p>
              <button type="button" className="privacy__danger" onClick={deleteData} disabled={deleting === 'busy'}>
                {deleting === 'busy' ? 'Deleting...' : 'Yes, delete'}
              </button>
              <button type="button" onClick={() => setDeleting('idle')} disabled={deleting === 'busy'}>
                Keep it
              </button>
            </>
          ) : (
            <>
              {deleting === 'failed' && <p className="privacy__failed">That didn't work. Please try again.</p>}
              <button type="button" className="privacy__danger" onClick={() => setDeleting('confirm')}>
                Delete my data
              </button>
            </>
          )}
          <button type="button" onClick={deleting === 'done' ? () => location.reload() : onClose}>
            Close
          </button>
        </div>
      </section>
    </div>
  )
}
