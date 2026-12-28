// Your daily scores, kept on this device (localStorage), for the "best daily"
// card on the title screen. Only finished dailies count (not preview days).
import { addDays, weekdayOf } from './themes'

const KEY = 'dailyScores'

/** { day: { total, max } } */
export function dailyScores() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    return saved && typeof saved === 'object' ? saved : {}
  } catch {
    return {}
  }
}

/** Saves a finished daily's score (once per day). */
export function recordDaily(day, total, max) {
  if (!day || !Number.isFinite(total)) return
  const all = dailyScores()
  if (all[day]?.total === total) return
  all[day] = { total, max }
  localStorage.setItem(KEY, JSON.stringify(all))
}

// (by how much of the most points it got: dailies used to be out of 500)
const part = (s) => s.total / (s.max ?? 500)

/** Your best daily so far: { day, total, max, played } or null. */
export function bestDaily() {
  const all = Object.entries(dailyScores())
  if (!all.length) return null
  const [day, best] = all.reduce((a, b) => (part(b[1]) > part(a[1]) ? b : a))
  return { day, total: best.total, max: best.max ?? 500, played: all.length }
}

/** The best daily before this one, as a part (0-1) of the most points (null if it's the first). */
export function bestBefore(day) {
  const others = Object.entries(dailyScores()).filter(([d]) => d !== day)
  return others.length ? Math.max(...others.map(([, s]) => part(s))) : null
}

// Unlimited's best night on this device: { night, total, before }, where
// `before` is the best until then (so asking again about the same night gives
// the same answer).
const NIGHT_KEY = 'unlimitedBest'
const MOST = 720

/** Saves an Unlimited night's score. Returns the best before it, 0-1 (null if it's the first). */
export function recordNight(night, total) {
  let best = null
  try {
    best = JSON.parse(localStorage.getItem(NIGHT_KEY))
  } catch {
    /* unreadable: start over */
  }
  if (best?.night === night) return best.before == null ? null : best.before / MOST
  if (!best || total > best.total) localStorage.setItem(NIGHT_KEY, JSON.stringify({ night, total, before: best?.total ?? null }))
  return best ? best.total / MOST : null
}

/** How many of the week's dailies (Sunday to Saturday) you've played. */
export function playedIn(day) {
  const scores = dailyScores()
  const start = addDays(day, -weekdayOf(day))
  return Array.from({ length: 7 }, (_, i) => addDays(start, i)).filter((d) => scores[d]).length
}
