// Each day of the week has its own theme: a name, and a landscape for the
// meadow (scene/biomes.js), and a pixel icon (components/icons.js; the emoji is
// only for the shared text). Which questions it gets is decided by the server
// (api/src/daily/themes.js), by the same ids.

// Sunday first
export const THEMES = [
  { id: 'sunday', name: 'Shepherd Sunday', emoji: '🌄', icon: 'crook', about: 'Science, history and everyday things', biome: 4 },
  { id: 'monday', name: 'Moor Monday', emoji: '🏰', icon: 'tower', about: 'General knowledge', biome: 2 },
  { id: 'tuesday', name: 'Tater Tuesday', emoji: '🥔', icon: 'pot', about: 'Food and drink', biome: 1 },
  { id: 'wednesday', name: 'Woolly Wednesday', emoji: '🐏', icon: 'ram', about: 'Animals and nature', biome: 0 },
  { id: 'thursday', name: 'Trail Thursday', emoji: '🥾', icon: 'signpost', about: 'Places near and far', biome: 3 },
  { id: 'friday', name: 'Fiddle Friday', emoji: '🎻', icon: 'harp', about: 'Movies, music, sports and games', biome: 4 },
  { id: 'saturday', name: 'Shamrock Saturday', emoji: '☘️', icon: 'shamrock', about: 'A bit of everything', biome: 0 },
]

export const themeOf = (id) => THEMES.find((t) => t.id === id) ?? null

// The next daily comes at midnight US Eastern (DAILY_TZ in the API's settings)
export const RESET_TZ = 'America/New_York'

/** The days ('YYYY-MM-DD') after and around a day, and the theme each has. */
export const addDays = (day, n) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10)
export const dayAfter = (day) => addDays(day, 1)
export const weekdayOf = (day) => new Date(`${day}T12:00:00Z`).getUTCDay()
export const themeOn = (day) => THEMES[weekdayOf(day)]

/** The day it is for the daily ('YYYY-MM-DD'), and its theme. */
export const gameToday = (now = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: RESET_TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
export const todaysTheme = () => themeOn(gameToday())

/** "5h 12m": until the next daily. */
export function untilNext(now = new Date()) {
  const [h, m] = new Intl.DateTimeFormat('en-GB', { timeZone: RESET_TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now).split(':').map(Number)
  const left = 24 * 60 - (h * 60 + m)
  return `${Math.floor(left / 60)}h ${left % 60}m`
}
