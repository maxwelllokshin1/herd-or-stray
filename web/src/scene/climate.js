// The season and the weather, everywhere there's countryside: the title, the
// daily and Unlimited (Pasture.jsx), your farm (HerdField.jsx) and the party's
// green (friends/partyField.js).
//
// The season is Ireland's, by the calendar Met Éireann uses (winter is December
// to February). The weather is what it's doing right now at the Cliffs of Moher
// (api/src/weather); if that can't be had, it's a fair day.
//
// To see any of them: add ?season=autumn&weather=storm&wind=50 (km/h) to the address.
import { BIOMES, recolored } from './biomes'
import { canvas } from './pixels'

export const SEASONS = ['spring', 'summer', 'autumn', 'winter']
const SKIES = {
  // how grey it is, and how dark (dark enough and the lanterns are lit)
  clear: { gloom: 0, dark: 0, says: 'Clear skies' },
  cloudy: { gloom: 0.12, dark: 0, says: 'A few clouds' },
  overcast: { gloom: 0.55, dark: 0, says: 'Cloudy' },
  fog: { gloom: 0.6, dark: 0.6, says: 'Foggy' },
  rain: { gloom: 0.65, dark: 0, says: 'Rain' },
  snow: { gloom: 0.5, dark: 0, says: 'Snow' },
  storm: { gloom: 0.95, dark: 0.9, says: 'Thunderstorm' },
}
const EVERY_MS = 15 * 60_000

/** Ireland's season on a date. */
export function seasonOn(date) {
  const month = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Dublin', month: 'numeric' }).format(date))
  return SEASONS[Math.floor(((month + 9) % 12) / 3)]
}

const query = new URLSearchParams(window.location.search)
const asked = {
  season: SEASONS.includes(query.get('season')) ? query.get('season') : null,
  sky: Object.hasOwn(SKIES, query.get('weather') ?? '') ? query.get('weather') : null,
  kmh: /^\d{1,3}$/.test(query.get('wind') ?? '') ? Number(query.get('wind')) : null,
}

const windSays = (kmh) => (kmh < 6 ? 'Calm' : kmh < 20 ? 'Light breeze' : kmh < 39 ? 'Breezy' : kmh < 62 ? 'Windy' : 'Gale')

const make = (weather) => {
  const { sky, amount = 0, temp = null } = weather ?? { sky: 'clear' }
  const kmh = asked.kmh ?? weather?.kmh ?? null
  const wind = asked.kmh != null ? Math.min(1, asked.kmh / 60) : (weather?.wind ?? 0.2)
  const known = SKIES[sky] ?? SKIES.clear
  const wet = sky === 'rain'
  return {
    season: asked.season ?? seasonOn(new Date()),
    sky,
    amount,
    wind,
    kmh,
    windSays: kmh == null ? null : windSays(kmh),
    temp,
    gloom: known.gloom + (wet ? amount * 0.2 : 0),
    dark: wet && amount > 0.5 ? 0.6 : known.dark,
    says: weather ? (wet || sky === 'snow' ? (amount < 0.3 ? `Light ${sky}` : amount > 0.8 ? `Heavy ${sky}` : known.says) : known.says) : null,
  }
}
let climate = make(asked.sky && { sky: asked.sky, amount: 0.7, wind: asked.sky === 'storm' ? 0.8 : 0.35, kmh: asked.sky === 'storm' ? 48 : 21 })
const listeners = new Set()

/** Now: { season, sky, amount, wind: 0-1, kmh and windSays (null: not known), temp (°C or null), gloom, dark: 0-1, says (null: not known) }. */
export const climateNow = () => climate
export function watchClimate(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

let timer = null
let readAt = -Infinity
async function read() {
  if (document.hidden || Date.now() - readAt < EVERY_MS - 5000) return
  readAt = Date.now()
  let weather = null
  try {
    const res = await fetch('/api/weather')
    if (res.ok) weather = (await res.json()).weather
  } catch {
    // offline: whatever it was doing, it still is
    return
  }
  climate = make(weather)
  listeners.forEach((fn) => fn())
}
/** Starts keeping up with the weather (once, however often it's called). */
export function startClimate() {
  if (timer || asked.sky) return
  timer = setInterval(read, EVERY_MS)
  document.addEventListener('visibilitychange', read)
  read()
}

// ---- the land's colours -------------------------------------------------------

const green = (h) => h >= 60 && h <= 175
const stubble = (h) => h >= 38 && h < 60
const LOOKS = {
  spring: null, // the meadow as it's painted
  summer: (h, s, l) => (green(h) ? [h - 9, s * 0.92, l * 0.96] : null),
  autumn: (h, s, l) => (green(h) ? [62 + (h - 60) * 0.26, s * 0.74, l * 0.92] : stubble(h) ? [27, s * 0.85, l * 0.88] : null),
  // Ireland stays green all winter, only duller, with frost where the light is
  winter: (h, s, l) => (green(h) ? (l > 0.62 ? [170, 0.3, 0.84] : [h + 6, s * 0.44, l * 0.98]) : stubble(h) ? [44, s * 0.4, l * 0.9] : null),
}
const snowy = BIOMES.find((b) => b.name === 'Snowy Hills').recolor

/** Changes whenever the land has to be painted again. */
export const landKey = () => `${climate.season}${climate.sky === 'snow' ? '-snow' : ''}`

/** A landscape (biomes.js) as it is in this season and weather. `grass`: leave the straw alone. */
export function seasonal(biome = BIOMES[0], { grass = false } = {}) {
  const steps = [climate.sky === 'snow' ? null : LOOKS[climate.season], biome.recolor, climate.sky === 'snow' ? snowy : null].filter(Boolean)
  if (!steps.length) return biome
  return {
    recolor(h, s, l) {
      if (grass && !green(h)) return null
      let now = [h, s, l]
      for (const step of steps) now = step(...now) ?? now
      return now
    },
  }
}
/** A picture of the land in the season's colours. */
export const inSeason = (img, options) => recolored(img, seasonal(BIOMES[0], options))

let shades = { key: null }
/** One of the grass's colours, in the season's (for shadows on it). */
export function grassShade(hex) {
  const key = landKey()
  if (shades.key !== key) shades = { key }
  if (!shades[hex]) {
    const c = canvas(1, 1)
    const g = c.getContext('2d')
    g.fillStyle = hex
    g.fillRect(0, 0, 1, 1)
    const [r, gr, b] = inSeason(c).getContext('2d').getImageData(0, 0, 1, 1).data
    // (on snow a shadow would come out nearly white)
    const k = climate.sky === 'snow' ? 0.82 : 1
    shades[hex] = `rgb(${Math.round(r * k)},${Math.round(gr * k)},${Math.round(b * k)})`
  }
  return shades[hex]
}

const capped = new WeakMap()
/** Something standing outside: with snow along the top of it, when it's snowing. */
export function outside(img) {
  if (climate.sky !== 'snow') return img
  if (capped.has(img)) return capped.get(img)
  const { width: w, height: h } = img
  const c = canvas(w, h)
  const g = c.getContext('2d', { willReadFrequently: true })
  g.drawImage(img, 0, 0)
  const a = g.getImageData(0, 0, w, h).data
  for (let x = 0; x < w; x++) {
    let y = 0
    while (y < h && a[(y * w + x) * 4 + 3] < 200) y++
    if (y > h - 5) continue // (nothing there, or it's the ground)
    g.fillStyle = '#ffffff'
    g.fillRect(x, y + 1, 1, 2)
    g.fillStyle = '#c8daf0'
    g.fillRect(x, y + 3, 1, 1)
  }
  capped.set(img, c)
  return c
}
