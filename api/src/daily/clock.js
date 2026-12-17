// The daily resets at midnight in this time zone (default: US Eastern).
export const DAILY_TZ = process.env.DAILY_TZ || 'America/New_York'

const formatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: DAILY_TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

// 'YYYY-MM-DD' of the game day a moment falls in.
export function gameDay(at = new Date()) {
  return formatter.format(at)
}

// 'YYYY-MM-DD' plus n days (calendar maths, no time zones involved).
export function addDays(day, n) {
  const d = new Date(`${day}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

export const isDay = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s))
