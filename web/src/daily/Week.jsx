// This week's dailies, one for each day: a tick for the ones you've played (from
// this device's scores), and what today's is about.
import PixelIcon from '../components/PixelIcon'
import { dailyScores, playedIn } from './best'
import { addDays, themeOn, weekdayOf } from './themes'

const SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/** `waiting`: today's isn't played yet (the title screen). */
export default function Week({ day, waiting = false }) {
  const scores = dailyScores()
  const start = addDays(day, -weekdayOf(day)) // Sunday
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i))
  const played = playedIn(day) + (!waiting && !scores[day] ? 1 : 0)
  const today = themeOn(day)
  return (
    <section className="week" aria-label="Your week">
      <p className="week__title">
        <strong>Your week</strong> <span>{played} of 7 dailies played</span>
      </p>
      <ul>
        {days.map((d) => {
          const theme = themeOn(d)
          const done = (d === day && !waiting) || !!scores[d]
          const is = [d === day && 'is-today', done ? 'is-played' : d < day && 'is-missed'].filter(Boolean).join(' ')
          return (
            <li key={d} className={is} aria-label={`${theme.name}: ${done ? 'played' : d === day ? 'today, not played yet' : d < day ? 'missed' : 'still to come'}`}>
              <span className="week__day">{d === day ? 'Today' : SHORT[weekdayOf(d)]}</span>
              <PixelIcon name={theme.icon} />
              <span className="week__mark">{done ? <PixelIcon name="tick" /> : d < day ? '–' : ''}</span>
            </li>
          )
        })}
      </ul>
      <p className="week__about">
        {waiting ? 'Today' : 'Today was'}: <strong>{today.name}</strong>, {today.about.toLowerCase()}
      </p>
    </section>
  )
}
