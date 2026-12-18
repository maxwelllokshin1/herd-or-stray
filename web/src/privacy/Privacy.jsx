// The privacy notice: a short line in the bottom-left corner of every screen,
// and the full notice (with "Delete my data") when it's opened.
//
// Keep this in step with what the game really does. What's stored is in
// api/src/schema.sql; only feedback is sent anywhere (to GitHub, by
// api/src/feedback/feedback.js); deleting is api/src/daily/privacy.js.
import { useEffect, useRef } from 'react'
import DeleteData from './DeleteData'
import './Privacy.css'

const UPDATED = 'December 17, 2026'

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

export default function PrivacyNotice({ onClose, onFeedback }) {
  const card = useRef(null)
  useEffect(() => card.current?.focus(), [])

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
            <strong>Your answers:</strong> every guess you type on a question (including ones that don't count), which
            listed answer it counted as, your score, and when you opened and answered each question. They're saved with
            your player ID, for the daily and Unlimited alike.
          </li>
          <li>
            <strong>Feedback you send</strong> through the in-game form: the kind (idea, bug, question or other) and
            your message, saved with your player ID so you can delete it and so one player can't flood the form.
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
          <li>To read your feedback and fix bugs or add ideas, and to filter out spam sent through the form.</li>
          <li>
            To keep the questions going on their own: the game picks each day's questions automatically, and the answer
            lists grow by themselves. When several different players type the same thing that isn't on the list yet
            (misspellings are grouped together), it becomes a new answer, counted as if each of them had given it. Only
            the answer is added, never who typed it.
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
          <li>
            <strong>GitHub,</strong> the service we use to track bugs and ideas. Feedback that passes our spam filter is
            sent there as the kind and the message only, without your name or player ID. Messages that look like spam are
            never sent.
          </li>
          <li>Anyone the law requires us to share it with.</li>
        </ul>

        <h3>How long we keep it</h3>
        <p>
          We keep your plays until you delete them. We keep feedback until we've dealt with it, and spam for up to 90
          days so we can check the filter. Your settings stay on your device until you clear your browser data.
        </p>

        <h3>Your choices</h3>
        <p>
          You can delete everything saved under your player ID at any time, with the button below or in Settings: your
          plays, name, answers, wrong guesses, unlimited games and feedback, and this device's saved name, settings and
          ID. Answers already added to an answer's count stay only as part of that number, with nothing tying them to
          you. Feedback already sent to GitHub has no name or ID on it, so tell us in a message if you'd like one removed.
        </p>

        <h3>Contact us</h3>
        <p>
          For questions, a copy of your data, or anything else, use the{' '}
          <button type="button" className="privacy__inline-link" onClick={onFeedback}>
            feedback form
          </button>{' '}
          (also in Settings). You don't need an account anywhere.
        </p>

        <h3>Children</h3>
        <p>This game isn't directed at children under 13, and we don't knowingly collect data from them.</p>

        <h3>Keeping it safe</h3>
        <p>
          The game is served over an encrypted connection (HTTPS) and its database isn't open to the public. No system is
          perfectly secure, so please don't type personal details into your name, answers or feedback.
        </p>

        <h3>Changes</h3>
        <p>If this notice changes, we'll update the date at the top.</p>

        <div className="privacy__actions">
          <DeleteData />
          <button type="button" onClick={onClose}>
            Close
          </button>
        </div>
      </section>
    </div>
  )
}
