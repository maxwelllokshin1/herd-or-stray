import { useEffect, useRef } from 'react'
import { fixedLoop } from '../effects/pixelCanvas'
import { loadBirdFrames } from './bird'
import { createDailyHerd } from './dailyHerd'
import { lightFor } from './daylight'
import { watchPastureGame } from './gameStore'
import { seeded } from './pixels'
import { FEET, frameOf, loadFlockArt, nextMood, randomBreed } from './flockArt'
import { loadWolfArt } from './wolf'
import { makeSprites } from './sprites'
import { loadScenery } from './scenery'
import { buildWorld } from './world'
import './Pasture.css'

// Art pixels on screen: the scene is always about this many pixels tall,
// scaled up by a whole number so pixels stay square and crisp.
const ART_HEIGHT = 220

// meadow sheep and rams (sprites/sheep, sprites/ram)
const WALK_SPEED = 0.3 // px per step (60 steps a second)
const JUMP_STEPS = 72 // 1.2s in the air
const JUMP_HEIGHT = 30
const JUMP_SPEED = 0.65 // px per step while in the air
const TAKE_OFF = (JUMP_SPEED * JUMP_STEPS) / 2 // distance before the fence to jump from

// the line of little sheep hopping a fence on the far hill
const LINE_SPEED = 0.12
const LINE_HOP_SPEED = 0.25 // a bit quicker over the fence
const LINE_HOP_STEPS = 88 // long enough to carry a sheep clear of the fence
const LINE_HOP_HEIGHT = 8
const LINE_TAKE_OFF = (LINE_HOP_SPEED * LINE_HOP_STEPS) / 2

/**
 * The animated Irish countryside behind the menus. The view stands still;
 * sheep wander the hills and the meadow (jumping the fence when they walk into
 * it), a line of sheep hops a fence on the far hill, clouds and low mist drift,
 * birds fly past and the plants sway. Purely decorative: it never takes input.
 */
export default function Pasture() {
  const ref = useRef(null)
  const tintRef = useRef(null)
  const landRef = useRef(null)

  useEffect(() => {
    const cnv = ref.current
    const ctx = cnv.getContext('2d')
    const rand = seeded(99)
    const between = (a, b) => a + rand() * (b - a)
    const sprites = makeSprites()

    let world = null
    let scenery = { layers: {}, sheep: {} } // your own background art (see scenery.js)
    let wolfArt = null // your sheep costume and the wolf inside (see wolf.js)
    let flockArt = null // the sheep and rams (see flockArt.js)
    let birdArt = null // sprites/bird
    let time = 0

    let meadowSheep = []
    let fenceX = 0
    let plants = []
    let clouds = []
    let wisps = []
    let birds = []
    let nextFlock = 240
    let hillBushes = []
    let herd = []
    let line = { fenceX: 0, depth: 0.08, sheep: [] }
    let game = { active: false } // what the daily wants shown (gameStore)
    let daily = null // the daily on the meadow, while one is being played
    let dailyKey = null
    let night = 0 // 0..1: how much moon and stars to draw
    let sky = 2 // time of day the sky shows (index into SKIES, fractional while it fades)
    let skyTarget = 2 // midday when no game is on
    let stars = []

    // ---------- layout (runs again on resize) ----------

    const layout = () => {
      const scale = Math.max(2, Math.round(window.innerHeight / ART_HEIGHT))
      const W = Math.ceil(window.innerWidth / scale)
      const H = Math.ceil(window.innerHeight / scale)
      cnv.width = W
      cnv.height = H
      cnv.style.width = `${W * scale}px`
      cnv.style.height = `${H * scale}px`
      ctx.imageSmoothingEnabled = false
      world = buildWorld(W, H, scenery.layers)
      const { groundY } = world

      fenceX = Math.round(W * 0.62)

      // meadow sheep: one on the fence line, one further forward (far enough
      // apart that they read as near and far, not stacked)
      const lines = [groundY, groundY + (H - groundY) * 0.85]
      meadowSheep = lines.map((y, i) => ({
        x: i === 0 ? Math.round(W * 0.15) : between(0, W - 32),
        line: Math.round(y),
        hasFence: i === 0,
        dir: rand() < 0.5 ? 1 : -1,
        breed: rand() < 0.5 ? 'sheep' : 'ram',
        mood: 'idle',
        timer: Math.floor(between(30, 200)),
        air: false,
        y: 0,
        vy: 0,
        landed: 0,
      }))

      plants = []
      for (let i = 0; i < W / 40; i++) {
        const kind = rand() < 0.55 ? 'gorse' : 'heather'
        plants.push({
          kind,
          x: Math.round(rand() * W),
          y: Math.round(groundY + 3 + rand() * (H - groundY - 4)),
          variant: Math.floor(rand() * 3),
          phase: Math.floor(rand() * 40),
        })
      }

      hillBushes = Array.from({ length: Math.ceil(W / 45) }, () => ({
        x: rand() * W,
        depth: rand(),
        kind: rand() < 0.6 ? 'smallGorse' : 'heather',
        variant: Math.floor(rand() * 3),
        phase: Math.floor(rand() * 40),
      }))

      herd = [
        ...Array.from({ length: Math.ceil(W / 55) }, () => ({ layer: 'midHills', set: 'nearSheep', walk: 0.05, minDepth: 0.4 })),
        ...Array.from({ length: Math.ceil(W / 70) }, () => ({ layer: 'farHills', set: 'farSheep', walk: 0.025 })),
      ].map((s) => ({
        ...s,
        x: rand() * W,
        // wanderers on the green hill stay below the jumping line
        depth: (s.minDepth ?? 0) + rand() * (1 - (s.minDepth ?? 0)),
        breed: rand() < 0.7 ? 0 : 1,
        dir: rand() < 0.5 ? 1 : -1,
        state: 'graze',
        timer: Math.floor(rand() * 300),
        pose: 'graze',
      }))

      // near the crest, so the line stands out against the fields behind
      line = { fenceX: Math.round(W * 0.38), depth: 0.08, sheep: [] }
      for (let x = W + 10; x > -14; x -= between(16, 30)) {
        line.sheep.push({ x, breed: rand() < 0.7 ? 0 : 1, hop: -1 })
      }

      if (!clouds.length) {
        clouds = Array.from({ length: Math.max(3, Math.ceil(W / 60)) }, (_, i) => ({
          sprite: sprites.clouds[i % sprites.clouds.length],
          x: rand() * (W + 60) - 30,
          ty: between(0.03, 0.3),
          speed: between(0.03, 0.09),
        }))
      }
      wisps = Array.from({ length: Math.max(2, Math.ceil(W / 110)) }, (_, i) => ({
        sprite: sprites.mist[i % sprites.mist.length],
        x: rand() * (W + 80) - 40,
        y: Math.round(H * between(0.4, 0.5)),
        speed: between(0.02, 0.05),
      }))
      birds = []
      stars = Array.from({ length: Math.ceil((W * H) / 900) }, () => ({
        x: Math.floor(rand() * W),
        y: Math.floor(rand() * H * 0.4),
        twinkle: Math.floor(rand() * 200),
      }))
      daily?.relayout(world)
    }

    let resizeTimer
    const onResize = () => {
      clearTimeout(resizeTimer)
      resizeTimer = setTimeout(layout, 120)
    }
    window.addEventListener('resize', onResize)

    let cancelled = false
    // the scene is laid out once your background art (if any) has loaded
    loadScenery().then((art) => {
      if (cancelled) return
      scenery = art
      if (art.sheep.near) sprites.nearSheep = art.sheep.near
      if (art.sheep.far) sprites.farSheep = art.sheep.far
      layout()
    })
    loadWolfArt().then((art) => {
      if (cancelled) return
      wolfArt = art
      syncDaily()
    })
    loadFlockArt().then((art) => {
      if (cancelled) return
      flockArt = art
      for (const s of meadowSheep) if (!art[s.breed]) s.breed = randomBreed(rand, art)
      syncDaily()
    })
    loadBirdFrames().then((frames) => {
      if (!cancelled) birdArt = frames
    })

    // the daily takes over the meadow sheep while it's being played
    const syncDaily = () => {
      if (!game.active) {
        daily = null
        return
      }
      if (!wolfArt || !flockArt) return // tried again once the sprites have loaded
      if (daily && game.key !== dailyKey) daily = null // a new round: start the meadow over
      dailyKey = game.key
      daily ??= createDailyHerd({ world, wolfArt, flockArt, rand, from: meadowSheep.map((m) => ({ x: m.x })) })
      daily.setTarget(game)
    }
    // morning to night as the questions are answered
    const applyLight = () => {
      const light = game.active ? lightFor(game.phase ?? 0) : null
      cnv.style.filter = light ? light.filter : ''
      tintRef.current.style.backgroundColor = light ? light.tint : 'transparent'
      landRef.current.style.backgroundColor = light ? light.land : 'transparent'
      night = light ? light.night : 0
      skyTarget = game.active ? Math.min(6, game.phase ?? 0) : 2
    }
    const unwatch = watchPastureGame((next) => {
      game = next
      syncDaily()
      applyLight()
    })

    // ---------- behaviour ----------

    const updateMeadowSheep = () => {
      const { W } = world
      for (const s of meadowSheep) {
        if (s.air) {
          s.x += s.dir * JUMP_SPEED
          s.y += s.vy
          s.vy -= (8 * JUMP_HEIGHT) / JUMP_STEPS ** 2
          if (s.y <= 0) {
            s.y = 0
            s.air = false
            s.landed = 6
          }
          continue
        }
        if (s.landed > 0) s.landed--

        // idle -> walking or sniff, sniff -> eating, then back to idle
        if (--s.timer <= 0) {
          const next = nextMood(s.mood, rand)
          s.mood = next.mood
          s.timer = next.steps
          if (s.mood === 'walking' && rand() < 0.5) s.dir *= -1
        }
        if (s.mood !== 'walking') continue

        // walk into the fence -> jump it; too close to take off -> turn back
        if (s.hasFence) {
          const legsMid = s.x + 16
          const ahead = (fenceX + 10 - legsMid) * s.dir
          if (ahead > TAKE_OFF - 0.5 && ahead <= TAKE_OFF + 0.5) {
            s.air = true
            s.vy = (4 * JUMP_HEIGHT) / JUMP_STEPS
            continue
          }
          if (ahead > 0 && ahead < TAKE_OFF - 0.5) s.dir *= -1
        }

        s.x += s.dir * WALK_SPEED
        if (s.x < -2 || s.x > W - 30) {
          s.x = Math.max(-2, Math.min(W - 30, s.x))
          s.dir *= -1
        }
      }
    }

    // when the wolf bursts out the sheep on the hills bolt for the nearest
    // edge and are gone; they wander back for the next round
    const updateHerd = () => {
      const { W } = world
      const panic = daily?.panic
      for (const s of herd) {
        if (panic) {
          if (s.gone) continue
          if (!s.fleeing) {
            s.fleeing = true
            s.dir = s.x + 5 < W / 2 ? -1 : 1
          }
          s.x += s.dir * s.walk * 14
          s.pose = Math.floor(time / 6) % 2 ? 'step' : 'look'
          if (panic === 'gone' || s.x < -16 || s.x > W + 4) s.gone = true
          continue
        }
        if (s.fleeing) {
          s.fleeing = s.gone = false
          s.x = rand() * (W - 10)
        }
        if (--s.timer <= 0) {
          const r = rand()
          s.state = r < 0.55 ? 'graze' : r < 0.8 ? 'look' : 'walk'
          s.timer = Math.floor(s.state === 'walk' ? between(100, 300) : between(80, 400))
          if (rand() < 0.4) s.dir *= -1
        }
        if (s.state === 'walk') {
          s.x += s.dir * s.walk
          if (s.x < 0 || s.x > W - 10) s.dir *= -1
          s.pose = Math.floor(time / 15) % 2 ? 'step' : 'look'
        } else if (s.state === 'graze') {
          s.pose = (time + s.timer) % 160 < 14 ? 'look' : 'graze'
        } else {
          s.pose = 'look'
        }
      }
    }

    const updateLine = () => {
      const { W } = world
      const panic = daily?.panic
      for (const s of line.sheep) {
        if (panic) {
          // the line breaks into a run (over the fence in a bound) and off the hill
          if (s.gone) continue
          s.x += LINE_SPEED * 6
          if (s.hop >= 0 && (s.hop += 3) > LINE_HOP_STEPS) s.hop = -2
          if (panic === 'gone' || s.x > W + 12) s.gone = true
          continue
        }
        if (s.gone) {
          s.gone = false
          s.x = rand() * (W + 26) - 14
          s.hop = s.x > line.fenceX ? -2 : -1
        }
        // hop: -1 = not yet, 0..LINE_HOP_STEPS = in the air, -2 = cleared it
        s.x += s.hop >= 0 ? LINE_HOP_SPEED : LINE_SPEED
        const ahead = line.fenceX + 5 - (s.x + 5)
        if (s.hop === -1 && ahead > 0 && ahead <= LINE_TAKE_OFF) s.hop = 0
        if (s.hop >= 0 && ++s.hop > LINE_HOP_STEPS) s.hop = -2
        if (s.x > W + 12) {
          s.x = -14
          s.hop = -1
          s.breed = rand() < 0.7 ? 0 : 1
        }
      }
    }

    const update = () => {
      if (!world) return
      time++
      updateHerd()
      updateLine()
      if (daily) daily.update()
      else if (flockArt) updateMeadowSheep()

      for (const m of wisps) {
        m.x -= m.speed
        if (m.x < -m.sprite[0].width) {
          m.x = world.W + between(5, 60)
          m.y = Math.round(world.H * between(0.4, 0.5))
        }
      }

      // the sky changes along with the CSS light (2.5s per step of the day)
      if (sky !== skyTarget) sky = Math.abs(skyTarget - sky) < 1 / 150 ? skyTarget : sky + Math.sign(skyTarget - sky) / 150

      for (const c of clouds) {
        c.x -= c.speed
        if (c.x < -c.sprite[0].width) {
          c.x = world.W + between(5, 40)
          c.ty = between(0.03, 0.3)
          c.sprite = sprites.clouds[Math.floor(rand() * sprites.clouds.length)]
        }
      }

      if (birdArt && --nextFlock <= 0) {
        const n = 1 + Math.floor(rand() * 3)
        const dir = rand() < 0.5 ? 1 : -1
        const y = between(0.06, 0.3) * world.H
        for (let i = 0; i < n; i++) {
          birds.push({
            x: dir > 0 ? -birdArt.width - i * 14 : world.W + i * 14,
            y: y + (i % 2) * 6,
            vx: dir * between(0.35, 0.5),
            dir,
            phase: Math.floor(rand() * 32),
          })
        }
        nextFlock = Math.floor(between(400, 1000))
      }
      for (const b of birds) {
        b.x += b.vx
        b.y += Math.sin((time + b.phase) / 20) * 0.08
      }
      birds = birds.filter((b) => b.x > -40 && b.x < world.W + 40)
    }

    // ---------- drawing ----------

    const surfaceY = (layer, x) => layer.surface[Math.max(0, Math.min(layer.period - 1, Math.round(x)))]

    const drawHerd = (layerName) => {
      const layer = world[layerName]
      const band = layerName === 'midHills' ? world.H * 0.07 : world.H * 0.04
      for (const s of herd) {
        if (s.layer !== layerName || s.gone) continue
        const set = sprites[s.set]
        const img = set[s.breed % set.length][s.dir][s.pose]
        const y = surfaceY(layer, s.x + img.width / 2) + 2 + s.depth * band - img.height
        ctx.drawImage(img, Math.round(s.x), Math.round(y))
      }
    }

    const drawLine = () => {
      const mid = world.midHills
      const band = world.H * 0.07
      const groundAt = (x) => surfaceY(mid, x) + 2 + line.depth * band
      const fence = sprites.smallFence
      ctx.drawImage(fence, line.fenceX, Math.round(groundAt(line.fenceX + 5) - fence.height + 1))
      for (const s of line.sheep) {
        if (s.gone) continue
        const hopping = s.hop >= 0
        const img = sprites.nearSheep[s.breed % sprites.nearSheep.length][1][hopping ? 'look' : Math.floor((time + s.x * 7) / 15) % 2 ? 'step' : 'look']
        const t = hopping ? s.hop / LINE_HOP_STEPS : 0
        const lift = hopping ? Math.round(4 * LINE_HOP_HEIGHT * t * (1 - t)) : 0
        ctx.drawImage(img, Math.round(s.x), Math.round(groundAt(s.x + 5) - img.height - lift))
      }
    }

    // draws something that has a picture per time of day, crossfading
    // between the two either side of the sky's current time
    const drawToned = (pics, x, y) => {
      const i = Math.min(pics.length - 2, Math.floor(sky))
      const t = sky - i
      if (t < 1) ctx.drawImage(pics[i], x, y)
      if (t > 0) {
        ctx.globalAlpha = t
        ctx.drawImage(pics[i + 1], x, y)
        ctx.globalAlpha = 1
      }
    }

    // a filled pixel circle
    const disc = (cx, cy, r, colour) => {
      ctx.fillStyle = colour
      for (let y = -r; y <= r; y++) {
        const half = Math.round(Math.sqrt(r * r - y * y))
        ctx.fillRect(cx - half, cy + y, half * 2 + 1, 1)
      }
    }

    // the sun climbs from the left, then sinks behind the mountains on the
    // right, growing bigger and redder as it goes down
    const SUN_PATH = [
      [0.12, 0.42], [0.24, 0.22], [0.4, 0.1], [0.56, 0.14], [0.68, 0.28], [0.78, 0.43], [0.84, 0.7],
    ]
    const SUN_COLOURS = [
      // glow, rim, core
      ['#ffd8b0', '#ffe6a0', '#fff6d8'],
      ['#fff4c0', '#fff6cc', '#fffef0'],
      ['#fff8d0', '#fffbe0', '#ffffff'],
      ['#ffe8a8', '#fff0b8', '#fffae0'],
      ['#ffc070', '#ffd880', '#fff0b0'],
      ['#ff8a40', '#ffb040', '#ffe070'],
      ['#ff8a40', '#ffb040', '#ffe070'],
    ]
    const drawSun = (W, H) => {
      const i = Math.min(SUN_PATH.length - 2, Math.floor(sky))
      const t = sky - i
      const [x0, y0] = SUN_PATH[i]
      const [x1, y1] = SUN_PATH[i + 1]
      const cx = Math.round(W * (x0 + (x1 - x0) * t))
      const cy = Math.round(H * (y0 + (y1 - y0) * t))
      const low = Math.max(0, Math.min(1, (sky - 3) / 2)) // 0 high up .. 1 setting
      const r = Math.round(5 + low * 3)
      const [glow, rim, core] = SUN_COLOURS[Math.round(sky)]
      ctx.globalAlpha = 0.25
      disc(cx, cy, r + 5, glow)
      ctx.globalAlpha = 0.45
      disc(cx, cy, r + 2, glow)
      ctx.globalAlpha = 1
      disc(cx, cy, r, rim)
      disc(cx, cy, r - 2, core)
    }

    // as the sun goes down the mountains turn into deep purple-blue
    // silhouettes against the glowing sky (multiplying a layer by itself
    // darkens just its own pixels), and darker again at night
    const drawShaded = (img) => {
      ctx.drawImage(img, 0, 0)
      const dusk = Math.max(0, Math.min(1, (sky - 3.5) / 1.5))
      if (!dusk) return
      ctx.globalCompositeOperation = 'multiply'
      ctx.globalAlpha = dusk * 0.85
      ctx.drawImage(img, 0, 0)
      if (sky > 5) {
        ctx.globalAlpha = sky - 5
        ctx.drawImage(img, 0, 0)
      }
      ctx.globalAlpha = 1
      ctx.globalCompositeOperation = 'source-over'
    }

    // twinkling stars and a big moon
    const drawNight = (W, H) => {
      ctx.globalAlpha = night
      ctx.fillStyle = '#ffffff'
      for (const st of stars) if ((time + st.twinkle) % 200 > 12) ctx.fillRect(st.x, st.y, 1, 1)
      const r = 7
      const mx = Math.round(W * 0.8)
      const my = Math.round(H * 0.12)
      disc(mx, my, r, '#fff6d0')
      ctx.fillStyle = '#e6dcae'
      ctx.fillRect(mx - 3, my - 2, 2, 2)
      ctx.fillRect(mx + 2, my + 2, 3, 2)
      ctx.globalAlpha = 1
    }

    const draw = () => {
      if (!world) return true
      const { W, H, groundY } = world
      ctx.clearRect(0, 0, W, H)
      drawToned(world.skies, 0, 0)
      if (sky < 6) drawSun(W, H)
      if (night > 0) drawNight(W, H)

      for (const c of clouds) drawToned(c.sprite, Math.round(c.x), Math.round(c.ty * H))
      if (birdArt) {
        for (const b of birds) {
          const fly = birdArt[b.dir].fly
          ctx.drawImage(fly[Math.floor((time + b.phase) / 7) % fly.length], Math.round(b.x), Math.round(b.y))
        }
      }

      drawShaded(world.farMountains.canvas)
      for (const m of wisps) drawToned(m.sprite, Math.round(m.x), m.y)
      drawShaded(world.nearMountains.canvas)

      const far = world.farHills
      ctx.drawImage(far.canvas, 0, 0)
      const ruinX = Math.round(W * 0.78)
      ctx.drawImage(sprites.ruin, ruinX, Math.round(surfaceY(far, ruinX + 12) - sprites.ruin.height + 2))
      drawHerd('farHills')

      const mid = world.midHills
      ctx.drawImage(mid.canvas, 0, 0)
      for (const b of hillBushes) {
        const img = sprites[b.kind][b.variant][Math.floor((time + b.phase) / 40) % 2]
        ctx.drawImage(img, Math.round(b.x), Math.round(surfaceY(mid, b.x) + 3 + b.depth * H * 0.07 - img.height))
      }
      drawLine()
      drawHerd('midHills')

      for (let x = 0; x < W; x += world.meadow.period) ctx.drawImage(world.meadow.canvas, x, 0)

      // meadow: plants, the fence and the sheep, back to front
      const items = [
        ...plants.map((p) => ({ y: p.y, draw: () => {
          const img = sprites[p.kind][p.variant % sprites[p.kind].length][Math.floor((time + p.phase) / 36) % 2]
          ctx.drawImage(img, p.x, p.y - img.height)
        } })),
        { y: groundY, draw: () => ctx.drawImage(sprites.fence, fenceX, groundY - sprites.fence.height + 1) },
      ]
      if (daily) {
        for (const item of daily.items()) items.push({ y: item.y, draw: () => item.draw(ctx) })
      } else if (flockArt) {
        for (const s of meadowSheep) {
          items.push({
            y: s.line + 0.5, // in front of a fence on the same line
            draw: () => {
              const x = Math.round(s.x)
              const shadow = Math.max(6, 18 - Math.round(s.y / 3))
              ctx.fillStyle = '#3f8a2a'
              ctx.fillRect(x + 16 - Math.floor(shadow / 2), s.line, shadow, 1)
              // in the air: mid-stride; just landed: standing
              const mood = s.air ? 'walking' : s.landed ? 'idle' : s.mood
              const frame = frameOf(flockArt, s.breed, s.dir, mood, s.air ? 0 : time)
              ctx.drawImage(frame, x, s.line - FEET - Math.round(s.y))
            },
          })
        }
      }
      items.sort((a, b) => a.y - b.y).forEach((item) => item.draw())

      return true
    }

    const stop = fixedLoop(update, draw)

    return () => {
      cancelled = true
      unwatch()
      stop()
      clearTimeout(resizeTimer)
      window.removeEventListener('resize', onResize)
    }
  }, [])

  return (
    <div className="pasture" aria-hidden="true">
      <canvas ref={ref} />
      <div ref={tintRef} className="pasture__tint" />
      <div ref={landRef} className="pasture__land-glow" />
    </div>
  )
}
