// The weather at the Cliffs of Moher (where the game's farm is), for the
// scenery to match. Read from Open-Meteo (open-meteo.com: free for
// non-commercial use, no key, CC BY 4.0, credited in Settings). The server asks
// at most once every FRESH_MS and shares the answer with everyone, so players'
// browsers never contact them and nothing about a player is sent.
const URL =
  'https://api.open-meteo.com/v1/forecast?latitude=52.97&longitude=-9.43&current=temperature_2m,weather_code,cloud_cover,wind_speed_10m'
const FRESH_MS = 15 * 60_000
const RETRY_MS = 2 * 60_000 // after it didn't answer
const STALE_MS = 3 * 60 * 60_000 // older than this isn't "now" any more
const TIMEOUT_MS = 4000

// how heavy, 0 to 1, for each WMO weather code that falls from the sky
const RAIN = { 51: 0.15, 53: 0.25, 55: 0.4, 56: 0.2, 57: 0.4, 61: 0.4, 63: 0.65, 65: 1, 66: 0.4, 67: 0.9, 80: 0.4, 81: 0.65, 82: 1 }
const SNOW = { 71: 0.35, 73: 0.65, 75: 1, 77: 0.3, 85: 0.4, 86: 0.9 }

/** Open-Meteo's `current` -> { sky, amount: 0-1, wind: 0-1, kmh: the same wind in km/h, temp: °C }, or null if it makes no sense. */
export function readWeather(current) {
  const code = current?.weather_code
  const temp = current?.temperature_2m
  if (!Number.isInteger(code) || !Number.isFinite(temp)) return null
  const cloud = Number.isFinite(current.cloud_cover) ? current.cloud_cover : 0
  const wind = Number.isFinite(current.wind_speed_10m) ? current.wind_speed_10m : 0
  const [sky, amount] =
    code >= 95 ? ['storm', 1]
    : RAIN[code] ? ['rain', RAIN[code]]
    : SNOW[code] ? ['snow', SNOW[code]]
    : code === 45 || code === 48 ? ['fog', 1]
    : code === 3 || cloud > 85 ? ['overcast', 0]
    : code === 2 || cloud > 40 ? ['cloudy', 0]
    : ['clear', 0]
  return { sky, amount, wind: Math.min(1, Math.max(0, wind / 60)), kmh: Math.round(wind), temp: Math.round(temp) }
}

/** A reader that remembers its answer. `get()` never throws: it's null when there's no weather to show. */
export function createWeather({ fetch = globalThis.fetch, now = Date.now } = {}) {
  let last = null
  let at = -Infinity // when `last` was read
  let next = -Infinity // when to ask again
  let asking = null
  const ask = async () => {
    try {
      const res = await fetch(URL, { signal: AbortSignal.timeout(TIMEOUT_MS) })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const read = readWeather((await res.json()).current)
      if (!read) throw new Error('an answer it could not read')
      last = read
      at = now()
      next = at + FRESH_MS
    } catch (err) {
      next = now() + RETRY_MS
      console.warn('[weather]', err.message) // (the game just shows a fair day)
    }
  }
  return {
    async get() {
      if (now() >= next) await (asking ??= ask().finally(() => (asking = null)))
      return now() - at < STALE_MS ? last : null
    },
  }
}

const weather = createWeather()

/** GET /api/weather -> { weather } */
export async function weatherRoute(_req, res) {
  res.set('Cache-Control', 'public, max-age=300')
  res.json({ weather: await weather.get() })
}
