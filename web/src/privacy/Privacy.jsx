// The privacy notice: a short line in the bottom-left corner of every screen,
// and the full notice (with "Delete my data") when it's opened.
//
// Keep this in step with what the game really does. What's stored is in
// api/src/schema.sql; only feedback is sent anywhere (to GitHub, by
// api/src/feedback/feedback.js), and the words of an unlisted guess (to
// Wikidata, by api/src/daily/lookup.js; the weather is asked for by the server, with
// nothing about a player); deleting is api/src/daily/privacy.js. Friends
// mode's rooms are api/src/friends/ (barn.js, routes.js).
import { useEffect, useRef } from 'react'
import DeleteData from './DeleteData'
import './Privacy.css'

const UPDATED = 'December 29, 2026'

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
            <strong>Friends mode (playing with friends in a room):</strong> the room's code, the nickname and sheep colour
            you pick, your sheepdog's name and looks, your answers, likes and score in that room, and whether you were caught by the wolf. This is kept
            only while the room is open, so a game survives the server restarting. The room and everything in it are
            deleted when its players leave, or once nobody has used it for 3 hours. Your answers in a room are also checked like the
            daily's: a guess that doesn't count is kept so we can improve the answer lists, but without your player ID or
            name.
          </li>
          <li>
            <strong>A note of which answers and likes you've already added</strong> to the worldwide counts in Friends
            mode (the question and your player ID, not what you said), so one player can't add the same answer over and
            over by replaying a question.
          </li>
          <li>
            <strong>Where you first came from,</strong> saved once on your first visit: the tag in the link you
            followed (for example "reddit", or "share" and "invite" for links the game makes) and the name of the site
            that linked here (such as reddit.com, never the full address). We use it, with your player ID, to see
            which posts bring new players and whether they come back.
          </li>
          <li>
            <strong>Feedback you send</strong> through the in-game form: the kind (idea, bug, question or other) and
            your message, saved with your player ID so you can delete it and so one player can't flood the form.
          </li>
          <li>
            <strong>Settings</strong> such as sound and timer length, your best scores, the sheep and badges you've collected, your sheepdog's name and looks, and the code of the
            Friends room you're in (so a refresh puts you back), kept only on your device.
          </li>
        </ul>
        <p>
          We don't ask for your email or location, don't use cookies or ads, and don't track you across other sites.
        </p>

        <h3>How we use it</h3>
        <ul>
          <li>To run the game: score your answers, keep your place, and stop a daily from being played twice.</li>
          <li>
            To improve the answers. Every Herd answer you give, in the daily, Unlimited or Friends mode, adds to the count of
            how many people gave that answer, and future scores are based on those counts. So does liking an answer in
            Friends mode. Daily answers are added once the day ends; the others are added straight away.
          </li>
          <li>To read your feedback and fix bugs or add ideas, and to filter out spam sent through the form.</li>
          <li>
            To keep the questions going on their own: the game picks each day's questions automatically, and the answer
            lists grow by themselves. When several different players type the same thing that isn't on the list yet
            (misspellings are grouped together), it becomes a new answer, counted as if each of them had given it. Only
            the answer is added, never who typed it.
          </li>
          <li>
            To check a guess that isn't on the list: on some questions our server looks it up on Wikidata, the free
            encyclopedia database. Only the words you typed are sent, never your name, player ID or address.
          </li>
        </ul>

        <h3>Who we share it with</h3>
        <p>
          We never sell your data or share it for advertising, and your answers are not sent to any AI service. It is only
          handled by:
        </p>
        <ul>
          <li>
            <strong>The other players in your Friends room,</strong> who see your nickname, sheep colour, sheepdog (its name and looks), answers, likes
            and score while you play together. In a survival round they also see what you type as you type it. Players in other rooms never see them.
          </li>
          <li>
            <strong>Anyone looking at the public games list,</strong> but only if the host makes your room public (rooms
            start private). The list shows the host&apos;s nickname, the room&apos;s code, how many players are in, their
            sheep colours, and how far along the game is. Anyone can then join and see what the other players see.
          </li>
          <li>
            <strong>The services that host the game,</strong> which carry its traffic and store its database for us.
          </li>
          <li>
            <strong>GitHub,</strong> the service we use to track bugs and ideas. Feedback that passes our spam filter is
            sent there as the kind and the message only, without your name or player ID. Messages that look like spam are
            never sent.
          </li>
          <li>
            <strong>Wikidata,</strong> which our server asks about a guess that isn't on the list yet. It gets the words of the
            guess and nothing about you.
          </li>
          <li>Anyone the law requires us to share it with.</li>
        </ul>

        <h3>How long we keep it</h3>
        <p>
          We keep your plays, and where you first came from, until you delete them. A Friends room is deleted when its players leave, or after 3 hours
          if nobody uses it. We keep feedback until we've dealt with it, and spam for up to 90 days so we can check
          the filter. Your settings stay on your device until you clear your browser data.
        </p>

        <h3>Your choices</h3>
        <p>
          You can delete everything saved under your player ID at any time, with the button below or in Settings: your
          plays, name, answers, wrong guesses, unlimited games, Friends mode notes, where you first came from and feedback, and this device's saved
          name, settings, scores, room code and ID. A Friends room keeps its own copy of your nickname and answers (so
          everyone can still see the results, even if you leave mid-game) until the room is deleted. Answers already added to an answer's count stay only as part of that number, with nothing tying them to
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
