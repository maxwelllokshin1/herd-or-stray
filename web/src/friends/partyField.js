// Friends mode's backdrop: the green just down the hill from the title. The
// same mountains and hills are on the skyline, the shepherd's cottage and a
// castle stand along the top, and a lane comes through the gate in the
// dry-stone wall and wanders down through the grass, where the flocks are.
//
// It has three moods: 'day' (a Herd side, and the lobby), 'night' (a Stray
// side: the moon, stars, lit windows and lanterns) and 'wolf' (his night: the
// same under a red moon). Everything's made of the title's and the farm's own
// pieces (scene/), so it always looks like the rest of the game.
import { climateNow, grassShade, inSeason, landKey, outside } from '../scene/climate'
import { drawFlag, drawPennant, drawPlant, drawTree } from '../scene/plants'
import { cloudFor, createWeatherArt } from '../scene/weatherArt'
import { farmArt } from '../scene/farmArt'
import { boulder, bunting, field, gateposts, straightWall } from '../scene/foldArt'
import { homeArt, smoke, washing } from '../scene/homeArt'
import { canvas, hash, seeded } from '../scene/pixels'
import { drawLantern, drawPole, litWindows, swingAt } from '../scene/roadside'
import { flowerFrame, peakOf } from '../scene/scenery'
import { spritesHere } from '../scene/sprites'
import { kept } from '../scene/warm'
import { buildWorld, skiesFor } from '../scene/world'

/** Screen pixels to each of its own (the sheep's are the same: --sprite-scale in SkyView.css). */
export const ART_PX = 2
/** How far down the screen the field starts (the skyline is above it). */
export const FIELD_AT = 0.3

const MOODS = {
  day: { sky: 2 },
  night: { sky: 6, land: '#5f6cb4', moon: ['#fff6d8', '#e6dcb8'], glow: '#b8c4ff' },
  wolf: { sky: 6, land: '#7c5290', wash: '#7a1838', moon: ['#ff7a5a', '#d84a3a'], glow: '#ff5a4a' },
}

function disc(g, cx, cy, r, colour, alpha = 1) {
  g.globalAlpha = alpha
  g.fillStyle = colour
  for (let y = -r; y <= r; y++) {
    const half = Math.round(Math.sqrt(r * r - y * y))
    g.fillRect(Math.round(cx) - half, Math.round(cy) + y, half * 2 + 1, 1)
  }
  g.globalAlpha = 1
}

// a picture with a colour laid over it, only where something's drawn (`c`: a canvas to use again)
function litBy(src, colour, c = canvas(src.width, src.height)) {
  const g = c.getContext('2d')
  g.globalCompositeOperation = 'copy'
  g.drawImage(src, 0, 0)
  g.globalCompositeOperation = 'multiply'
  g.fillStyle = colour
  g.fillRect(0, 0, c.width, c.height)
  g.globalCompositeOperation = 'destination-in'
  g.drawImage(src, 0, 0)
  g.globalCompositeOperation = 'source-over'
  return c
}

/**
 * The scene for a W x H canvas: { paint(ctx, mood, time), fall(ctx, time) (the
 * rain or snow, for a canvas over the sheep) }. `scenery`: your own
 * castles, flowers and hills (loadScenery), or null while they load.
 */
export const partyField = (W, H, scenery, calm = false) => kept(`party ${W} ${H} ${landKey()} ${!!scenery} ${calm}`, () => paintParty(W, H, scenery, calm))

const partyHills = (W, H, scenery) => {
  const top = Math.round(H * FIELD_AT)
  return kept(`hills ${W} ${top} ${!!scenery}`, () => buildWorld(W, Math.round(top / 0.8), scenery?.layers ?? {}))
}
const HILLS = ['farMountains', 'nearMountains', 'farHills', 'midHills']

/** What of it can be painted before it's wanted, a piece at a time. */
export const partyAhead = (W, H, scenery, calm = false) => [
  ...HILLS.map((key) => () => partyHills(W, H, scenery)[key].canvas),
  () => partyField(W, H, scenery, calm),
  ...['day', 'night', 'wolf'].map((mood) => () => partyField(W, H, scenery, calm).ready(mood)),
]

function paintParty(W, H, scenery, calm) {
  const top = Math.round(H * FIELD_AT)
  const wide = W >= 300
  const rand = seeded(31)
  const sprites = spritesHere()
  const art = farmArt()
  const home = homeArt()

  // ---- where everything stands ----
  const gate = { x: Math.round(W * (wide ? 0.82 : 0.7)), gap: 14 }
  const lane = { x: gate.x, y: top - 30, ry: 30, gap: 13 } // (a "fold" whose mouth is the gate)
  const cottage = { x: wide ? Math.round(W * 0.05) : -14, y: top + 13 }
  const poles = (wide ? [0.045 + 108 / W, 0.36, 0.64, 0.745] : [0.5]).map((k) => ({ x: Math.round(W * k), y: top + 9, tall: 34 }))
  const rocks = [
    { x: Math.round(W * 0.025), y: Math.round(top + (H - top) * 0.5), r: 9 },
    { x: Math.round(W * 0.975), y: Math.round(top + (H - top) * 0.72), r: 12 },
    { x: Math.round(W * 0.06), y: H - 6, r: 7 },
  ]
  const grass = field(W, H, lane, { x: cottage.x + home.door.x, y: cottage.y }, [], top)
  const dirt = grass.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data
  const onDirt = (x, y) => [0, 4, 8].some((d) => {
    const i = (Math.min(H - 1, y) * W + Math.min(W - 1, x + d)) * 4
    return dirt[i] > dirt[i + 1]
  })
  const turf = inSeason(grass)
  const weather = createWeatherArt({ W, H, horizon: top, ground: top, calm })
  const flowers = scenery?.flowers ?? []
  const plants = Array.from({ length: Math.ceil((W * (H - top)) / 2300) }, () => ({
    x: Math.round(rand() * W),
    y: Math.round(top + 18 + rand() * (H - top - 18)),
    kind: rand() < 0.4 ? 'shamrock' : 'flower',
    pick: Math.floor(rand() * 12),
    phase: Math.floor(rand() * 4000),
  })).filter((p) => !onDirt(p.x, p.y - 1) && !(p.y < top + 26 && p.x < cottage.x + 116))

  // ---- the skyline: the title's own hills, seen from lower down ----
  const world = partyHills(W, H, scenery)
  const castles = [...(scenery?.castles ?? [])].sort((a, b) => a.width - b.width)
  const castle = castles.length ? castles[Math.floor(castles.length / 2)] : null

  const clouds = Array.from({ length: 2 * Math.max(3, Math.ceil(W / 90)) }, (_, i) => ({ dull: i % 2 === 1, pics: sprites.clouds[i % sprites.clouds.length], x: rand() * W, y: Math.round(rand() * top * 0.5) - 3, speed: 0.02 + rand() * 0.035 }))
  const stars = Array.from({ length: Math.ceil((W * top) / 420) }, () => ({ x: Math.floor(rand() * W), y: Math.floor(rand() * top * 0.75), twinkle: Math.floor(rand() * 200) }))
  const skies = skiesFor(W, top)

  // the ground and all that stands still on it, by day
  const land = () => {
    const c = canvas(W, H)
    const g = c.getContext('2d')
    for (const key of HILLS) {
      const layer = world[key]
      const up = key.endsWith('Mountains') ? Math.round(top * 0.16) : 0 // (or the hills would hide them)
      const pic = inSeason(layer.canvas)
      for (let x = 0; x < W; x += layer.period) g.drawImage(pic, x, -up)
    }
    if (castle) g.drawImage(outside(castle), Math.round(W * (wide ? 0.93 : 0.3) - castle.width / 2), top - castle.height - 4)
    g.drawImage(turf, 0, 0)
    // the wall along the back, with its gate for the lane
    const wall = outside(inSeason(straightWall(W)))
    const from = gate.x - gate.gap
    const to = gate.x + gate.gap
    const y = top + 8 - wall.height
    g.drawImage(wall, 0, 0, from, wall.height, 0, y, from, wall.height)
    g.drawImage(wall, to, 0, W - to, wall.height, to, y, W - to, wall.height)
    for (const x of [from, to]) g.drawImage(gateposts[0], x - (gateposts[0].width >> 1), top + 11 - gateposts[0].height)
    // gorse and heather grown up against it
    for (let x = 6, i = 0; x < W; x += 26 + Math.floor(hash(i, 3, 12) * 60), i++) {
      if (Math.abs(x - gate.x) < 34 || x < cottage.x + 112) continue
      const kinds = hash(i, 4, 12) < 0.5 ? sprites.gorse : sprites.heather
      const pic = [kinds[i % kinds.length]].flat()[0]
      g.drawImage(pic, x, top + 10 - pic.height)
    }
    const { house } = home
    g.fillStyle = grassShade('#2f8a22')
    g.fillRect(cottage.x + 4, cottage.y - 1, house.day.width - 6, 2)
    g.drawImage(outside(house.day), cottage.x, cottage.y - house.day.height)
    if (wide) {
      g.drawImage(home.churn, cottage.x + house.day.width + 2, cottage.y + 2 - home.churn.height)
      g.drawImage(outside(art.cross), Math.round(W * 0.9), top + 14 - art.cross.height)
    }
    for (const [i, r] of rocks.entries()) {
      const pic = boulder(r.r, i + 2)
      g.fillStyle = grassShade('#2f8a22')
      g.fillRect(r.x - r.r + 2, r.y, r.r * 2, 2)
      g.drawImage(outside(pic), r.x - (pic.width >> 1), r.y - pic.height + 3)
    }
    return c
  }

  // ...and all that the wind moves, painted as it goes: the trees, the flag, the
  // bunting, the washing and what grows in the grass
  const ends = wide ? [...poles, { x: W + 4, y: top + 4, tall: 34 }] : [{ x: -4, y: top, tall: 34 }, ...poles, { x: W + 4, y: top, tall: 34 }]
  const trees = wide ? [0.235, 0.54, 0.965] : [0.93]
  const backToFront = plants.filter((p) => !rocks.some((r) => Math.abs(r.x - p.x - 8) < r.r + 12 && Math.abs(r.y - p.y) < 12)).sort((a, b) => a.y - b.y)
  const blowing = (g, time) => {
    if (castle) {
      const tip = peakOf(castle)
      drawPennant(g, Math.round(W * (wide ? 0.93 : 0.3) - castle.width / 2) + tip.x, top - castle.height - 4 + tip.y, time)
    }
    for (const [i, k] of trees.entries()) drawTree(g, i, W * k, top + 10, time)
    drawFlag(g, gate.x - gate.gap - 12, top + 11, time)
    if (wide) {
      const line = washing(time)
      g.drawImage(line, cottage.x + home.house.day.width + 40, top + 13 - line.height)
    }
    for (const p of poles) drawPole(g, p.x, p.y, p.tall)
    for (let i = 1; i < ends.length; i++) bunting(g, ends[i - 1].x + 1, ends[i - 1].y - ends[i - 1].tall, ends[i].x, ends[i].y - ends[i].tall, 9, time)
    for (const [i, p] of backToFront.entries()) {
      if (p.kind === 'shamrock') g.drawImage(art.shamrocks[Math.floor((time + p.phase) / 40) % 2], p.x, p.y - 6)
      else if (!flowers.length) drawPlant(g, i, p.x, p.y, time)
      else {
        const pic = flowerFrame(flowers[p.pick % flowers.length], p.phase + (time * 1000) / 60)
        g.drawImage(pic, p.x, p.y - pic.height)
      }
    }
  }
  const moving = canvas(W, H)
  const dimmed = canvas(W, H)
  const drawBlowing = (g, mood, time) => {
    const m = moving.getContext('2d')
    m.clearRect(0, 0, W, H)
    blowing(m, time)
    g.drawImage(MOODS[mood].land ? litBy(moving, MOODS[mood].land, dimmed) : moving, 0, 0)
  }

  // (painted the first time each is wanted)
  const made = {}
  const landOf = (mood) => {
    made.day ??= land()
    return (made[mood] ??= litBy(made.day, MOODS[mood].land))
  }

  /** Draws the whole scene. `time` is in steps of 1/60 s. */
  function paint(g, mood, time) {
    const m = MOODS[mood]
    const dark = !!m.land
    g.globalAlpha = 1
    g.drawImage(skies[m.sky], 0, 0)
    if (m.wash) {
      g.globalAlpha = 0.45
      g.fillStyle = m.wash
      g.fillRect(0, 0, W, top)
      g.globalAlpha = 1
    }
    const sun = { x: Math.round(W * (wide ? 0.72 : 0.86)), y: Math.round(top * (wide ? 0.3 : 0.2)) }
    if (dark) {
      g.fillStyle = '#ffffff'
      for (const s of stars) if ((time + s.twinkle) % 200 > 12) g.fillRect(s.x, s.y, 1, 1)
      disc(g, sun.x, sun.y, 17, m.glow, 0.14)
      disc(g, sun.x, sun.y, 13, m.glow, 0.2)
      disc(g, sun.x, sun.y, 9, m.moon[0])
      for (const [x, y, r] of [[-3, -2, 2], [3, 3, 2], [3, -4, 1]]) disc(g, sun.x + x, sun.y + y, r, m.moon[1])
    } else {
      disc(g, sun.x, sun.y, 13, '#fff8d0', 0.25)
      disc(g, sun.x, sun.y, 10, '#fff8d0', 0.45)
      disc(g, sun.x, sun.y, 7, '#fffbe0')
      disc(g, sun.x, sun.y, 5, '#ffffff')
    }
    weather.drawSky(g, time, m.sky)
    const { gloom, dark: dim, wind } = climateNow()
    for (const c of clouds) {
      if (c.dull && gloom <= 0.35) continue
      const pic = cloudFor(c.pics)[m.sky]
      const run = W + pic.width + 20
      g.drawImage(pic, Math.round(((c.x + time * c.speed * (0.6 + wind * 2.5)) % run) - pic.width - 10), c.y)
    }
    g.drawImage(landOf(mood), 0, 0)
    drawBlowing(g, mood, time)
    const roof = cottage.y - home.house.day.height
    if (dark || dim) g.drawImage(litWindows(), cottage.x, roof)
    for (const p of poles) drawLantern(g, p.x, p.y, dark ? 1 : dim, p.tall, swingAt(p.x, time))
    smoke(g, cottage.x + home.smoke.x, roof, time)
    weather.drawFog(g, time, top * 0.5, top * 0.75, m.sky, 0.6)
    weather.drawShade(g, m.sky)
  }
  return { paint, fall: weather.drawFall, ready: landOf }
}
