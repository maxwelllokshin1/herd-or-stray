// Your daily scores, kept on this device (localStorage), for the "best daily"
// card on the title screen. Only finished dailies count (not preview days).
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

/** Your best daily so far: { day, total, max, played } or null. */
export function bestDaily() {
  const all = Object.entries(dailyScores())
  if (!all.length) return null
  const [day, best] = all.reduce((a, b) => (b[1].total > a[1].total ? b : a))
  return { day, total: best.total, max: best.max ?? 500, played: all.length }
}
