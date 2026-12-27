// The weather itself, in the scenes' own square pixels: grey skies, rain, snow,
// fog and lightning, what the season has blowing about (petals, butterflies,
// leaves). climate.js says what it's doing; plants.js has what grows.
//
// Everything's placed by the time alone (in steps of 1/60 s), so a scene can
// draw as often as it likes.
import { climateNow } from './climate'
import { canvas, hash } from './pixels'

const mod = (a, n) => ((a % n) + n) % n
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t))
const clamp01 = (v) => Math.max(0, Math.min(1, v))

// ---- the sky ----------------------------------------------------------------------

const greys = new WeakMap()
/** A cloud (a picture for each time of day), in the grey it is on a dull day. */
export function cloudFor(pics) {
  if (climateNow().gloom < 0.35) return pics
  if (!greys.has(pics))
    greys.set(pics, pics.map((pic) => {
      const c = canvas(pic.width, pic.height)
      const g = c.getContext('2d')
      g.drawImage(pic, 0, 0)
      g.globalCompositeOperation = 'source-atop'
      g.globalAlpha = 0.5
      g.fillStyle = '#5d6a80'
      g.fillRect(0, 0, c.width, c.height)
      return c
    }))
  return greys.get(pics)
}

const DAY = [142, 160, 184]
const DUSK = [104, 80, 116]
const NIGHT = [22, 28, 50]
const FLASH = 16 // steps a lightning flash takes to die away
const BETWEEN = 900 // ...and there's one in every so many (15 s)

const LEAVES = ['#e0701e', '#c8481e', '#e8a828', '#9a5a24']

/**
 * The weather over a W x H scene. `horizon`: where the sky ends; `ground`:
 * where the near grass starts; `dir`: the way the wind blows (1: to the right).
 * `calm`: no lightning, and nothing falling, for anyone who'd rather things didn't move.
 */
export function createWeatherArt({ W, H, horizon, ground, dir = 1, calm = false }) {
  const area = W * H
  let shown = null // the gloom, easing towards what it should be
  let last = 0
  const gloomAt = (time) => {
    const to = climateNow().gloom
    if (shown == null || time < last) shown = to
    const step = (time - last) / 180
    last = time
    shown = Math.abs(to - shown) <= step ? to : shown + Math.sign(to - shown) * step
    return shown
  }
  // the lightning now: { since (steps), seed }, or null
  const strike = (time) => {
    if (calm || climateNow().sky !== 'storm') return null
    const n = Math.floor(time / BETWEEN)
    const since = time - n * BETWEEN - Math.floor(hash(n, 1, 47) * (BETWEEN - FLASH))
    return since >= 0 && since < FLASH ? { since, seed: n } : null
  }

  return {
    /** Over the sky, the sun and the stars. `tone`: the time of day, as in SKIES (world.js). */
    drawSky(g, time, tone) {
      const gloom = gloomAt(time)
      if (gloom > 0) {
        const colour = tone < 5 ? mix(DAY, DUSK, clamp01(tone - 4)) : mix(DUSK, NIGHT, clamp01(tone - 5))
        g.globalAlpha = Math.min(0.92, gloom * 1.2)
        g.fillStyle = `rgb(${colour})`
        g.fillRect(0, 0, W, horizon)
        g.globalAlpha = 1
      }
      const bolt = strike(time)
      if (!bolt) return
      g.globalAlpha = 0.3 * (1 - bolt.since / FLASH)
      g.fillStyle = '#e8f0ff'
      g.fillRect(0, 0, W, horizon)
      g.globalAlpha = 1 - bolt.since / FLASH
      g.fillStyle = '#fff6d8'
      let x = Math.round(W * (0.1 + 0.8 * hash(bolt.seed, 2, 47)))
      for (let y = 0; y < horizon * 0.85; y += 5) {
        const to = x + Math.round((hash(bolt.seed, y, 48) - 0.5) * 12)
        g.fillRect(Math.min(x, to), y, Math.abs(to - x) + 2, 1)
        g.fillRect(to, y, 2, 5)
        x = to
      }
      g.globalAlpha = 1
    },

    /** A bank of fog lying across the land, `tall` deep from `y`. */
    drawFog(g, time, y, tall, tone, thick = 0.5) {
      if (climateNow().sky !== 'fog') return
      const colour = mix([226, 232, 238], [70, 82, 120], clamp01(tone - 5))
      g.fillStyle = `rgb(${colour})`
      for (let k = 0; k < 3; k++) {
        g.globalAlpha = thick * (0.45 + k * 0.12)
        const top = y + (tall * k) / 5
        for (let x = 0; x < W; x += 4) {
          const roll = Math.sin(x / (19 + k * 9) + (time * dir) / (260 + k * 90) + k * 2) * 2.4 + Math.sin(x / 47 - time / 500 + k) * 3
          g.fillRect(x, Math.round(top + roll), 4, Math.round(tall - (tall * k) / 2.6))
        }
      }
      g.globalAlpha = 1
    },

    /** The dull light on the land (over everything standing on it). */
    drawShade(g, tone) {
      if (!shown) return
      g.globalCompositeOperation = 'multiply'
      g.globalAlpha = shown * (climateNow().sky === 'snow' ? 0.14 : 0.42) * (tone > 5 ? 0.5 : 1)
      g.fillStyle = '#7686ac'
      g.fillRect(0, 0, W, H)
      g.globalAlpha = 1
      g.globalCompositeOperation = 'source-over'
    },

    /** What's in the air, over everything: rain, snow, or what the season has blowing about. */
    drawFall(g, time) {
      if (calm) return
      const { sky, amount, wind, season } = climateNow()
      // gusts, once it's properly windy: long thin streaks with a curl at the end
      if (wind > 0.45) {
        const n = Math.ceil((W / 90) * (wind - 0.3) * 2)
        for (let i = 0; i < n; i++) {
          const long = 18 + Math.round(hash(i, 1, 50) * 22)
          const trip = W + long * 2
          const at = hash(i, 2, 50) * trip * 2 + time * (1.6 + wind * 2.4)
          const go = Math.floor(at / (trip * 2)) // (half the time it's between gusts)
          const along = at - go * trip * 2
          if (along > trip) continue
          const x = Math.round(dir > 0 ? along - long : W - along)
          const y = Math.round(H * (0.12 + hash(i, go, 51) * 0.75))
          g.fillStyle = 'rgba(255,255,255,0.5)'
          g.fillRect(x, y, long, 1)
          g.fillRect(x + (dir > 0 ? -6 : 10), y + 3, long - 4, 1)
          const tip = dir > 0 ? x + long : x - 1
          g.fillRect(tip, y - 2, 1, 2)
          g.fillRect(tip - dir * 2, y - 3, 2, 1)
        }
      }
      if (sky === 'rain' || sky === 'storm') {
        const heavy = sky === 'storm' ? 1 : amount
        const n = Math.round(area / (620 - 400 * heavy))
        const slant = (0.12 + wind * 0.7) * dir
        for (let i = 0; i < n; i++) {
          const fast = 3.6 + hash(i, 1, 43) * 2 + heavy
          const long = 3 + Math.round(hash(i, 2, 43) * 2 + heavy * 2)
          const y = mod(hash(i, 3, 43) * H + time * fast, H + 10) - 8
          const x = mod(hash(i, 4, 43) * W + time * fast * slant, W + 10) - 5
          g.fillStyle = i % 3 ? 'rgba(206,226,255,0.5)' : 'rgba(255,255,255,0.65)'
          const half = long >> 1
          g.fillRect(Math.round(x), Math.round(y), 1, half)
          g.fillRect(Math.round(x + half * slant), Math.round(y) + half, 1, long - half)
        }
        // and where it lands
        g.fillStyle = 'rgba(232,242,255,0.75)'
        for (let i = 0; i < n / 4; i++) {
          const at = time + hash(i, 5, 43) * 26
          const go = Math.floor(at / 26)
          const age = at - go * 26
          if (age > 11) continue
          const x = Math.floor(hash(i, go, 44) * W)
          const y = Math.floor(ground + 2 + hash(i, go, 45) * (H - ground - 3))
          if (age < 5) g.fillRect(x, y, 2, 1)
          else {
            g.fillRect(x - 2, y - 1, 1, 1)
            g.fillRect(x + 3, y - 1, 1, 1)
            g.fillRect(x, y, 2, 1)
          }
        }
        return
      }
      if (sky === 'snow') {
        const n = Math.round(area / (900 - 550 * amount))
        g.fillStyle = '#ffffff'
        for (let i = 0; i < n; i++) {
          const near = hash(i, 1, 46)
          const fast = 0.3 + near * 0.5
          const y = mod(hash(i, 2, 46) * H + time * fast, H + 4) - 2
          const x = mod(hash(i, 3, 46) * W + time * fast * (0.2 + wind) * dir + Math.sin(time / 50 + i) * 4, W + 4) - 2
          const size = near > 0.55 ? 2 : 1
          g.fillRect(Math.round(x), Math.round(y), size, size)
        }
        return
      }
      if (season === 'winter' || sky === 'fog') return
      const n = Math.ceil(W / (season === 'autumn' ? 24 : 42))
      for (let i = 0; i < n; i++) {
        const flap = Math.floor((time + i * 31) / 9) % 2
        if (season === 'summer') {
          // butterflies, over the grass
          const x = mod(hash(i, 1, 49) * W + time * 0.12 * (i % 2 ? 1 : -1) + Math.sin(time / 41 + i) * 9, W + 8) - 4
          const y = ground + hash(i, 2, 49) * (H - ground) * 0.7 + Math.sin(time / 23 + i * 2) * 5
          g.fillStyle = ['#ffffff', '#ffd23a', '#ff8a00', '#8fd0f0'][i % 4]
          const wide = flap ? 2 : 1
          g.fillRect(Math.round(x) - wide, Math.round(y) - 1, wide, 2)
          g.fillRect(Math.round(x) + 1, Math.round(y) - 1, wide, 2)
          g.fillStyle = '#2a1d3a'
          g.fillRect(Math.round(x), Math.round(y) - 1, 1, 3)
          continue
        }
        const fast = 0.22 + hash(i, 3, 49) * 0.25
        const y = mod(hash(i, 4, 49) * H + time * fast, H + 6) - 3
        const x = mod(hash(i, 5, 49) * W + time * fast * (0.6 + wind * 3) * dir + Math.sin(time / 34 + i) * 7, W + 6) - 3
        g.fillStyle = season === 'autumn' ? LEAVES[i % LEAVES.length] : i % 2 ? '#f7a8c4' : '#ffe0ec'
        g.fillRect(Math.round(x), Math.round(y), flap ? 3 : 2, flap ? 1 : 2)
        if (season === 'autumn' && flap) g.fillRect(Math.round(x) + 1, Math.round(y) + 1, 2, 1)
      }
    },
  }
}
