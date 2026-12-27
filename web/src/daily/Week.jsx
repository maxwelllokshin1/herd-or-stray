// This week's dailies: a stamp for each day you've played (from this device's
// scores), and which theme comes next.
import PixelIcon from '../components/PixelIcon'
import { dailyScores } from './best'
import { addDays, dayAfter, themeOn, weekdayOf } from './themes'

/** `waiting`: today's isn't played yet (the title screen). */
export default function Week({ day, waiting = false }) {
  const scores = dailyScores()
  const start = addDays(day, -weekdayOf(day)) // Sunday
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i))
  const played = days.filter((d) => (d === day && !waiting) || scores[d]).length
  return (
    <ul className="week" aria-label={`${played} of 7 days played this week`}>
      {days.map((d) => {
        const theme = themeOn(d)
        const is = d === day ? (waiting ? 'is-waiting' : 'is-today') : scores[d] ? 'is-played' : d === dayAfter(day) && !waiting ? 'is-next' : ''
        return (
          <li key={d} className={is} title={theme.name}>
            <PixelIcon name={theme.icon} />
            {theme.id[0].toUpperCase()}
          </li>
        )
      })}
    </ul>
  )
}
