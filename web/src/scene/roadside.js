// What stands along the title's and the main game's meadow, in the same pieces
// as the party's green (friends/partyField.js): the dry-stone wall (the wooden
// fence is the way through it), the trodden lane, and the fair's lantern poles
// and bunting. All of it slides by with the meadow on Unlimited's walk, and
// the lanterns and windows light up when it gets dark.
import { recolored, biomeAt } from './biomes'
import { climateNow, outside, seasonal } from './climate'
import { bunting, straightWall, trodden } from './foldArt'
import { homeArt, smoke } from './homeArt'
import { drawFlag, drawTree } from './plants'
import { canvas, draw, hash, loopNoise, outlined, seeded } from './pixels'

const POLE = 34 // how tall a lantern pole is

/** A lantern, out or lit. */
export const lantern = (lit) =>
  outlined(
    draw(7, 10, (x, y) => {
      if (x < 1 || x > 5 || y < 1 || y > 8) return null
      if (y === 1) return x === 3 ? '#8b6239' : null
      if (y === 2 || y === 8) return '#6e6e6e'
      return x === 1 || x === 5 ? '#6e6e6e' : lit ? (x === 3 && y > 3 && y < 7 ? '#fff6d8' : '#ffd23a') : '#8fd0f0'
    }),
  )
const lamps = [lantern(false), lantern(true)]

/** A lantern's pole, standing at (x, foot). */
export function drawPole(g, x, foot, tall = POLE) {
  g.fillStyle = '#000000'
  g.fillRect(x - 1, foot - tall - 1, 4, tall + 1)
  g.fillStyle = '#a87b4c'
  g.fillRect(x, foot - tall, 2, tall - 1)
}
/** How far a lantern at `x` has swung on its hook. */
export const swingAt = (x, time) => Math.round(Math.sin(time / 19 + x) * climateNow().wind * 1.9)
/** ...and its lantern. `lit`: 0 to 1, how dark it is. */
export function drawLantern(g, x, foot, lit, tall = POLE, swing = 0) {
  x += swing
  if (lit > 0.3)
    for (const [r, alpha] of [[15, 0.1], [10, 0.14]]) {
      g.globalAlpha = alpha * lit
      g.fillStyle = '#ffd23a'
      for (let y = -r; y <= r; y++) {
        const half = Math.round(Math.sqrt(r * r - y * y))
        g.fillRect(x + 1 - half, foot - tall + 12 + y, half * 2 + 1, 1)
      }
      g.globalAlpha = 1
    }
  g.drawImage(lamps[lit > 0.3 ? 1 : 0], x - 2, foot - tall + 7)
}

let lights = null
/** Just the cottage's lit windows: where its day and evening pictures differ. */
export function litWindows() {
  if (lights) return lights
  const { day, evening } = homeArt().house
  const { width: w, height: h } = day
  const read = (c) => c.getContext('2d').getImageData(0, 0, w, h)
  const a = read(day).data
  const b = read(evening)
  for (let i = 0; i < a.length; i += 4) if (a[i] === b.data[i] && a[i + 1] === b.data[i + 1] && a[i + 2] === b.data[i + 2]) b.data[i + 3] = 0
  lights = canvas(w, h)
  lights.getContext('2d').putImageData(b, 0, 0)
  return lights
}

const mod = (a, n) => ((a % n) + n) % n

/** The roadside for a world ({ W, H, groundY }), with the fence at `fenceX` (`fenceW` wide). */
export function createRoadside({ W, H, groundY }, fenceX, fenceW) {
  const span = Math.ceil((W + 300) / 35) * 35 // it comes round again after this far
  const home = homeArt()
  const day = home.house.day
  // the wall, with a gap for the fence
  const wall = straightWall(span)
  wall.getContext('2d').clearRect(fenceX + 1, 0, fenceW - 2, wall.height)
  // the lane: worn into the grass, fading out where the strip joins up
  const deep = H - groundY
  const wander = loopNoise(span, seeded(12), [[2, 1], [5, 0.5], [9, 0.25]])
  const wide = loopNoise(span, seeded(13), [[3, 1], [7, 0.6]])
  const lane = draw(span, deep, (x, y) => {
    if (y < 7) return null
    const bx = (x >> 1) * 2
    const by = (y >> 1) * 2
    const off = Math.abs(by - deep * (0.56 + wander[bx % span] * 0.12)) / (4.6 + wide[bx % span] * 1.8)
    const ends = Math.max(0, 1 - Math.min(x, span - x) / 16)
    return trodden(x, y, 1 - off ** 1.5 - ends * 1.6, '#359c22')
  })
  // the poles, clear of the fence and the cottage (which stands where the title has it)
  const cottage = W < 200 ? W - 46 : W - day.width - Math.max(3, Math.round(W * 0.03))
  const clear = (x) => (x < fenceX - 10 || x > fenceX + fenceW + 8) && (x < cottage - 6 || x > cottage + day.width + 6)
  const every = span / Math.max(4, Math.round(span / 105))
  const poles = []
  for (let x = 18; x < span - 20; x += every) {
    const at = [0, 14, -14, 28, -28, 42].map((d) => Math.round(x + d)).find((k) => clear(k) && !poles.some((p) => Math.abs(p - k) < 40))
    if (at != null) poles.push(at)
  }
  // trees behind the wall, and the flag by the gate
  const trees = []
  for (let x = 40; x < span - 30; x += 95) {
    const at = x + Math.round(hash(x, 1, 58) * 40)
    if (clear(at) && !poles.some((p) => Math.abs(p - at) < 20)) trees.push(at)
  }
  const flag = fenceX - 9
  const looks = new Map()
  const lookOf = (i) => {
    if (!looks.has(i)) looks.set(i, { wall: outside(recolored(wall, seasonal(biomeAt(i)))), lane: recolored(lane, seasonal(biomeAt(i))) })
    return looks.get(i)
  }
  // a picture as wide as the strip, wherever it's slid to; and fading between landscapes
  const strip = (g, key, y, slid, look) => {
    const x = -mod(slid, span)
    const each = (i) => [x, x + span].forEach((k) => k < W && g.drawImage(lookOf(i)[key], k, y))
    if (look.fade < 1) {
      each(look.from)
      g.globalAlpha = look.fade
    }
    each(look.to)
    g.globalAlpha = 1
  }
  const where = (x, slid, room) => mod(x - slid + room, span) - room

  return {
    /** The season or the weather has changed the land's colours. */
    repaint: () => looks.clear(),
    /** Paints it in a landscape's colours, ready to be shown. */
    ready: lookOf,
    /** Where something in the strip (at `x`) is on the screen. */
    at: (x, slid) => where(x, slid, 60),
    /** The lane, straight onto the meadow. `slid`: how far the meadow has gone by. */
    drawLane: (g, slid, look) => strip(g, 'lane', groundY, slid, look),
    /** The lanterns' light, for a canvas over the night's shade (which would dull it). */
    drawLamps(g, slid, lit, time) {
      for (const x of poles) {
        const at = Math.round(where(x, slid, 160))
        if (at > -20 && at < W + 20) drawLantern(g, at, groundY + 1, lit, POLE, swingAt(x, time))
      }
    },
    /** What stands up: [{ y, draw(ctx) }]. `cottages`: is there one to pass (the title has its own). */
    items({ slid, time, lit, look, cottages }) {
      const foot = groundY + 1
      const out = [
        {
          y: groundY - 2,
          draw: (g) => {
            for (const [i, x] of trees.entries()) {
              const at = Math.round(where(x, slid, 40))
              if (at < W + 40) drawTree(g, i, at, groundY - 5, time, -1)
            }
          },
        },
        {
          y: groundY - 1,
          draw: (g) => {
            strip(g, 'wall', groundY + 2 - wall.height, slid, look)
            for (const [i, x] of poles.entries()) {
              const next = i + 1 < poles.length ? poles[i + 1] : poles[0] + span
              const at = Math.round(where(x, slid, 160))
              if (at > W + 6) continue
              if (i % 3 !== 2 && next - x < 170) bunting(g, at + 1, foot - POLE, at + next - x, foot - POLE, 8, time, -1)
            }
            for (const x of poles) {
              const at = Math.round(where(x, slid, 160))
              if (at < -20 || at > W + 20) continue
              drawPole(g, at, foot)
              drawLantern(g, at, foot, 0, POLE, swingAt(x, time))
            }
            const at = Math.round(where(flag, slid, 40))
            if (at < W + 40) drawFlag(g, at, foot, time, -1)
          },
        },
      ]
      if (cottages) {
        const x = Math.round(where(cottage, slid, day.width + 10))
        const y = groundY + 3
        if (x < W)
          out.push({
            y,
            draw: (g) => {
              smoke(g, x + home.smoke.x, y - day.height, time, -1)
              g.drawImage(outside(day), x, y - day.height)
              if (lit <= 0.3) return
              g.globalAlpha = lit
              g.drawImage(litWindows(), x, y - day.height)
              g.globalAlpha = 1
            },
          })
      }
      return out
    },
  }
}
