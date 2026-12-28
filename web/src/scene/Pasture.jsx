import { useEffect, useRef } from 'react'
import { fixedLoop } from '../effects/pixelCanvas'
import { loadBirdFrames } from './bird'
import { createDailyHerd } from './dailyHerd'
import { createEndlessWalk } from './endlessWalk'
import { biomeAt, recolored } from './biomes'
import { climateNow, grassShade, landKey, outside, seasonal, watchClimate } from './climate'
import { drawFarPlant, drawPennant, drawPlant } from './plants'
import { cloudFor, createWeatherArt } from './weatherArt'
import { isStill } from '../daily/moves'
import { createFarm, petLift, residents } from './farm'
import { watchFarm } from './farmStore'
import * as sfx from '../audio/sfx'
import { lightFor } from './daylight'
import { watchPastureGame } from './gameStore'
import { seeded } from './pixels'
import { FEET, frameOf, loadFlockArt, nextMood, randomBreed } from './flockArt'
import { loadWolfArt } from './wolf'
import { makeSprites } from './sprites'
import { dogArt } from './dogStore'
import { createRoadside } from './roadside'
import { flowerFrame, halved, loadScenery, peakOf } from './scenery'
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

const LAYERS = ['farMountains', 'nearMountains', 'farHills', 'midHills', 'meadow'] // back to front (world.js)

/**
 * The animated Irish countryside behind the menus. The view stands still;
 * sheep wander the hills and the meadow (jumping the fence when they walk into
 * it), a line of sheep hops a fence on the far hill, clouds and low mist drift,
 * birds fly past and the plants sway. On the title screen the meadow is your
 * farm (farm.js), and its animals like being petted; otherwise it's only a view.
 */
export default function Pasture() {
  const ref = useRef(null)
  const lampRef = useRef(null)
  const tintRef = useRef(null)
  const landRef = useRef(null)
  const nameRef = useRef(null)

  useEffect(() => {
    const cnv = ref.current
    const ctx = cnv.getContext('2d')
    const lamps = lampRef.current.getContext('2d')
    let lampsOut = true
    const rand = seeded(99)
    const between = (a, b) => a + rand() * (b - a)
    const sprites = makeSprites()

    let world = null
    let scenery = { layers: {}, sheep: {}, castles: [], flowers: [] } // your own background art (see scenery.js)
    let wolfArt = null // your sheep costume and the wolf inside (see wolf.js)
    let flockArt = null // the sheep and rams (see flockArt.js)
    let birdArt = null // sprites/bird
    let time = 0

    let meadowSheep = []
    const farm = createFarm({ rand })
    let mine = { sheep: [], level: 1, visiting: false } // your farm (farmStore)
    let scale = 2
    let fenceX = 0
    let weather = null // the rain, the snow, the grey sky (weatherArt.js)
    let painted = landKey() // the season (and snow) the land's painted in
    let road = null // the wall, the lane and the lantern poles (roadside.js)
    let walked = 0 // where the camera was, and how long since it moved: is your dog walking?
    let rested = 99
    let plants = []
    let clouds = []
    let wisps = []
    let birds = []
    let nextFlock = 240
    let hillBushes = []
    let castles = [] // your castles, scattered over the far and mid hills
    let herd = []
    let line = { fenceX: 0, depth: 0.08, sheep: [] }
    let game = { active: false } // what the daily wants shown (gameStore)
    let daily = null // the daily on the meadow, while one is being played
    let dailyKey = null
    let night = 0 // 0..1: how much moon and stars to draw
    let sky = 2 // time of day the sky shows (index into SKIES, fractional while it fades)
    let skyTarget = 2 // midday when no game is on
    let skyStep = 1 / 150 // a change of time of day takes about 2.5s, however big
    // Unlimited's walk: the countryside scrolls past and its landscape changes
    // (biomes.js); `fade` crossfades from the one before to this one
    let biome = 0
    let biomeFrom = 0
    let fade = 1
    let looks = new Map() // landscape -> its recoloured layers (made the first time it's needed)
    let stars = []

    // the meadow's sheep: one on the fence line, the rest further forward (far
    // enough apart that they read as near and far, not stacked)
    const fillMeadow = () => {
      const { W, H, groundY } = world
      const who = residents(mine, W, rand) ?? [0, 1].map(() => ({ breed: rand() < 0.5 ? 'sheep' : 'ram' }))
      meadowSheep = who.map((s, i) => ({
        ...s,
        x: i === 0 ? Math.round(W * 0.15) : ((i * 0.38 + between(0, 0.2)) % 1) * (W - 32),
        line: Math.round(groundY + (i / (who.length - 1)) * (H - groundY) * 0.85),
        hasFence: i === 0,
        dir: rand() < 0.5 ? 1 : -1,
        mood: 'idle',
        timer: Math.floor(between(30, 200)),
        air: false,
        y: 0,
        vy: 0,
        landed: 0,
        pet: 0,
      }))
    }

    // ---------- layout (runs again on resize) ----------

    const layout = () => {
      scale = Math.max(2, Math.round(window.innerHeight / ART_HEIGHT))
      const W = Math.ceil(window.innerWidth / scale)
      const H = Math.ceil(window.innerHeight / scale)
      cnv.width = W
      cnv.height = H
      cnv.style.width = `${W * scale}px`
      cnv.style.height = `${H * scale}px`
      Object.assign(lamps.canvas, { width: W, height: H })
      Object.assign(lamps.canvas.style, { width: cnv.style.width, height: cnv.style.height })
      ctx.imageSmoothingEnabled = false
      world = buildWorld(W, H, scenery.layers)
      looks = new Map()
      const { groundY } = world

      fenceX = Math.round(W * 0.62)
      road = createRoadside(world, fenceX, sprites.fence.width)
      weather = createWeatherArt({ W, H, horizon: Math.round(H * 0.62), ground: groundY, dir: -1, calm: isStill() })

      fillMeadow()
      farm.layout(world)

      // your flowers (assets/scenery/flowers) take the place of the gorse and heather
      const flowers = scenery.flowers.length ? scenery.flowers : null
      plants = []
      for (let i = 0; i < W / (flowers ? 28 : 26); i++) {
        const kind = flowers ? 'flower' : 'plant'
        plants.push({
          kind,
          x: Math.round(rand() * W),
          y: Math.round(groundY + (flowers ? 3 : 11) + rand() * (H - groundY - (flowers ? 4 : 12))),
          variant: Math.floor(rand() * (flowers ? flowers.length : 3)),
          phase: Math.floor(rand() * 4000),
        })
      }

      // the mid hills: a few flowers there too, half size (fewer than on the meadow)
      hillBushes = Array.from({ length: Math.ceil(W / (flowers ? 70 : 45)) }, () => ({
        x: rand() * W,
        depth: rand(),
        kind: flowers ? 'flower' : 'plant',
        variant: Math.floor(rand() * (flowers ? flowers.length : 3)),
        phase: Math.floor(rand() * (flowers ? 4000 : 40)),
      }))

      // your castles: scattered at random over the far hills and the mid hills,
      // each picture used in turn so they don't all look the same. The far
      // ones are half size (they're further away). No two overlap, and none
      // stands on a fence: the meadow's, or the one the hill sheep jump.
      castles = []
      if (scenery.castles.length) {
        const full = scenery.castles
        const half = full.map(halved)
        const widest = Math.max(...full.map((c) => c.width))
        const span = W + widest * 2 + 40
        const taken = [] // [from, to] across the screen, at the start (nothing has scrolled yet)
        const clear = (x, w, pad) => taken.every(([a, b]) => x + w + pad <= a || x - pad >= b)
        // the fences: the meadow's, and the little one on the mid hills
        taken.push([fenceX - 4, fenceX + sprites.fence.width + 4], [Math.round(W * 0.38) - 4, Math.round(W * 0.38) + sprites.smallFence.width + 4])
        let pick = Math.floor(rand() * full.length)
        for (const [layer, imgs, every] of [
          ['midHills', full, 150],
          ['farHills', half, 95],
        ]) {
          const want = Math.max(1, Math.round(span / every))
          let placed = 0
          for (let tries = 0; tries < want * 8 && placed < want; tries++) {
            const img = imgs[pick % imgs.length]
            const x = rand() * (span - img.width)
            if (!clear(x, img.width, layer === 'midHills' ? 18 : 10)) continue
            pick++
            placed++
            taken.push([x, x + img.width])
            // each stands at the front of the strip its hill's sheep walk in
            // (and is drawn after them), so they pass behind it, never over it
            const band = layer === 'midHills' ? 0.07 : 0.04
            castles.push({ layer, img, span, x, depth: band + rand() * 0.015 })
          }
        }
      }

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
        clouds = Array.from({ length: 2 * Math.max(3, Math.ceil(W / 60)) }, (_, i) => ({
          dull: i % 2 === 1, // (only out on a dull day)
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
      syncDaily()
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

    // the daily (or Unlimited's walk) takes over the meadow sheep while it's being played
    const syncDaily = () => {
      if (!game.active) {
        daily = null
        return
      }
      if (!wolfArt || !flockArt || !world) return // tried again once the sprites have loaded
      if (daily && game.key !== dailyKey) daily = null // a new round: start the meadow over
      dailyKey = game.key
      const make = game.mode === 'endless' ? createEndlessWalk : createDailyHerd
      daily ??= make({ world, wolfArt, flockArt, rand, from: meadowSheep.map((m) => ({ x: m.x })) })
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
      skyStep = Math.max(1 / 150, Math.abs(skyTarget - sky) / 150)
      const next = game.active ? (game.biome ?? 0) : 0
      if (next !== biome) {
        biomeFrom = biome
        biome = next
        fade = game.active ? 0 : 1 // back on the title screen: straight to the meadow
      }
    }
    const unwatch = watchPastureGame((next) => {
      game = next
      syncDaily()
      applyLight()
    })

    const unwatchClimate = watchClimate(() => {
      if (landKey() === painted) return
      painted = landKey()
      looks = new Map()
      road?.repaint()
    })

    const unwatchFarm = watchFarm((next) => {
      const same = next.sheep.join() === mine.sheep.join()
      mine = next
      if (world && !same) fillMeadow()
    })

    // a tap on the meadow itself (not on a panel or a button) pets whoever's there
    let nameTimer
    const onTap = (e) => {
      if (daily || game.active || mine.visiting || !world || e.button !== 0 || !(e.target instanceof Element) || !e.target.matches('html, body, #root, .screen--title')) return
      const pet = farm.petAt(meadowSheep, mine.level, e.clientX / scale, e.clientY / scale)
      if (!pet) return
      if (pet.dog) sfx.woof()
      else sfx.baa({ who: pet.name === 'A stray sheep' ? undefined : pet.name, kind: / ram$/.test(pet.name) ? 'ram' : undefined, pan: ((pet.x * scale) / window.innerWidth - 0.5) * 1.4 })
      const tag = nameRef.current
      tag.textContent = pet.name
      tag.hidden = false
      tag.style.left = `${Math.max(60, Math.min(window.innerWidth - 60, pet.x * scale))}px`
      tag.style.top = `${(pet.y - 18) * scale}px`
      clearTimeout(nameTimer)
      nameTimer = setTimeout(() => (tag.hidden = true), 1300)
    }
    window.addEventListener('pointerdown', onTap)

    // ---------- scrolling (Unlimited's walk) ----------

    const cam = () => daily?.camera ?? 0
    const mod = (a, n) => ((a % n) + n) % n
    // how far a layer has slid: the further back, the slower it goes (parallax)
    const off = (layer) => Math.round(cam() * layer.speed)
    // where something that sits on a layer is on screen, wrapping round so
    // there's always more countryside coming
    const wrapX = (x, layer, span = world.W + 40) => mod(x - off(layer) + 20, span) - 20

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
        if (s.pet > 0) s.pet--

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
          const sx = wrapX(s.x, world[s.layer])
          if (!s.fleeing) {
            s.fleeing = true
            s.dir = sx + 5 < W / 2 ? -1 : 1
          }
          s.x += s.dir * s.walk * 14
          s.pose = Math.floor(time / 6) % 2 ? 'step' : 'look'
          if (panic === 'gone' || sx < -16 || sx > W + 4) s.gone = true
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
          if (panic === 'gone' || wrapX(s.x, world.midHills) > W + 12) s.gone = true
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
      if (!world || mine.visiting) return // (visiting: the farm is in front of it)
      time++
      updateHerd()
      updateLine()
      if (daily) daily.update()
      else if (flockArt) {
        updateMeadowSheep()
        farm.update()
      }

      for (const m of wisps) {
        m.x -= m.speed
        if (m.x < -m.sprite[0].width) {
          m.x = world.W + between(5, 60)
          m.y = Math.round(world.H * between(0.4, 0.5))
        }
      }

      // the sky changes along with the CSS light
      if (sky !== skyTarget) sky = Math.abs(skyTarget - sky) <= skyStep ? skyTarget : sky + Math.sign(skyTarget - sky) * skyStep
      // a new landscape fades in over about 4 seconds (once it's been painted, a layer a step)
      if (fade < 1) {
        const next = fade === 0 && LAYERS.find((key) => !looks.get(biome)?.[key])
        if (next) lookOf(next, biome)
        else {
          if (fade === 0) road.ready(biome)
          fade = Math.min(1, fade + 1 / 240)
        }
      }

      const blow = 0.6 + climateNow().wind * 2.5
      for (const c of clouds) {
        c.x -= c.speed * blow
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

    // the top of a layer's land at screen x
    const surfaceY = (layer, x) => layer.surface[mod(Math.round(x) + off(layer), layer.period)]

    // a layer's picture in a landscape's colours
    const lookOf = (key, i) => {
      if (!looks.has(i)) looks.set(i, {})
      const set = looks.get(i)
      set[key] ??= recolored(world[key].canvas, seasonal(biomeAt(i)))
      return set[key]
    }
    // a whole layer, slid along and repeated across the screen, in the
    // landscape it's in now (fading in over the one before)
    const drawLayer = (key, paint = (img, x) => ctx.drawImage(img, x, 0)) => {
      const layer = world[key]
      const start = -mod(off(layer), layer.period)
      const each = (img) => {
        for (let x = start; x < world.W; x += layer.period) paint(img, x)
      }
      if (fade < 1) {
        each(lookOf(key, biomeFrom))
        if (!fade) return
        ctx.globalAlpha = fade
        each(lookOf(key, biome))
        ctx.globalAlpha = 1
      } else each(lookOf(key, biome))
    }

    const drawHerd = (layerName) => {
      const layer = world[layerName]
      const band = layerName === 'midHills' ? world.H * 0.07 : world.H * 0.04
      for (const s of herd) {
        if (s.layer !== layerName || s.gone) continue
        const set = sprites[s.set]
        const img = set[s.breed % set.length][s.dir][s.pose]
        const x = wrapX(s.x, layer)
        const y = surfaceY(layer, x + img.width / 2) + 2 + s.depth * band - img.height
        ctx.drawImage(img, Math.round(x), Math.round(y))
      }
    }

    const drawLine = () => {
      const mid = world.midHills
      const band = world.H * 0.07
      const groundAt = (x) => surfaceY(mid, x) + 2 + line.depth * band
      const fence = sprites.smallFence
      const fx = wrapX(line.fenceX, mid)
      ctx.drawImage(fence, fx, Math.round(groundAt(fx + 5) - fence.height + 1))
      for (const s of line.sheep) {
        if (s.gone) continue
        const sx = wrapX(s.x, mid)
        const hopping = s.hop >= 0
        const img = sprites.nearSheep[s.breed % sprites.nearSheep.length][1][hopping ? 'look' : Math.floor((time + s.x * 7) / 15) % 2 ? 'step' : 'look']
        const t = hopping ? s.hop / LINE_HOP_STEPS : 0
        const lift = hopping ? Math.round(4 * LINE_HOP_HEIGHT * t * (1 - t)) : 0
        ctx.drawImage(img, Math.round(sx), Math.round(groundAt(sx + 5) - img.height - lift))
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
    const drawShaded = (key) => {
      drawLayer(key)
      const dusk = Math.max(0, Math.min(1, (sky - 3.5) / 1.5))
      if (!dusk) return
      ctx.globalCompositeOperation = 'multiply'
      const darken = (alpha) => drawLayer(key, (img, x) => {
        const before = ctx.globalAlpha
        ctx.globalAlpha = before * alpha
        ctx.drawImage(img, x, 0)
        ctx.globalAlpha = before
      })
      darken(dusk * 0.85)
      if (sky > 5) darken(sky - 5)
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

    // your castles on a hill layer: standing on its ridge, coming round again as it scrolls
    const drawCastles = (key) => {
      const layer = world[key]
      for (const c of castles) {
        if (c.layer !== key) continue
        const x = mod(c.x - off(layer) + c.img.width, c.span) - c.img.width
        if (x > world.W) continue
        const y = surfaceY(layer, x + c.img.width / 2) + 2 + c.depth * world.H
        ctx.drawImage(outside(c.img), Math.round(x), Math.round(y - c.img.height))
        if (key === 'midHills') {
          const tip = peakOf(c.img)
          drawPennant(ctx, Math.round(x) + tip.x, Math.round(y - c.img.height) + tip.y, time, -1)
        }
      }
    }

    const draw = () => {
      if (!world || mine.visiting) return true
      const { W, H, groundY } = world
      ctx.clearRect(0, 0, W, H)
      drawToned(world.skies, 0, 0)
      if (!daily) farm.drawSky(ctx, mine.level) // (the rainbow: behind the sun and the clouds)
      if (sky < 6) drawSun(W, H)
      if (night > 0) drawNight(W, H)

      weather.drawSky(ctx, time, sky)
      const dull = climateNow().gloom > 0.35
      for (const c of clouds) if (dull || !c.dull) drawToned(cloudFor(c.sprite), Math.round(c.x), Math.round(c.ty * H))
      if (birdArt) {
        for (const b of birds) {
          const fly = birdArt[b.dir].fly
          ctx.drawImage(fly[Math.floor((time + b.phase) / 7) % fly.length], Math.round(b.x), Math.round(b.y))
        }
      }

      drawShaded('farMountains')
      for (const m of wisps) drawToned(m.sprite, Math.round(m.x), m.y)
      drawShaded('nearMountains')
      weather.drawFog(ctx, time, H * 0.4, H * 0.3, sky, 0.75)

      const far = world.farHills
      drawLayer('farHills')
      if (!castles.length) {
        const ruinX = wrapX(Math.round(W * 0.78), far, Math.max(far.period, W + 60))
        ctx.drawImage(sprites.ruin, ruinX, Math.round(surfaceY(far, ruinX + 12) - sprites.ruin.height + 2))
      }
      drawHerd('farHills')
      drawCastles('farHills') // in front of the far sheep: they walk behind it

      const mid = world.midHills
      drawLayer('midHills')
      for (const [i, b] of hillBushes.entries()) {
        const bx = wrapX(b.x, mid)
        const foot = surfaceY(mid, bx) + 3 + b.depth * H * 0.07
        if (b.kind !== 'flower') {
          drawFarPlant(ctx, i, bx, foot)
          continue
        }
        const img = flowerFrame(scenery.flowers[b.variant], ((time + b.phase) * 1000) / 60, true)
        ctx.drawImage(img, Math.round(bx), Math.round(foot - img.height))
      }
      drawLine()
      drawHerd('midHills')
      drawCastles('midHills') // in front of the hill's sheep: they walk behind it
      weather.drawFog(ctx, time, H * 0.66, H * 0.2, sky, 0.4)

      drawLayer('meadow')
      const slid = off(world.meadow)
      const look = fade ? { from: biomeFrom, to: biome, fade } : { from: biomeFrom, to: biomeFrom, fade: 1 }
      const lit = Math.max(climateNow().dark, Math.min(1, sky - 4.4)) // the lanterns, from sunset on (and in a storm)
      road.drawLane(ctx, slid, look)
      if (lit > 0.3 || !lampsOut) lamps.clearRect(0, 0, W, H)
      lampsOut = lit <= 0.3
      if (!lampsOut) road.drawLamps(lamps, slid, lit, time)

      // meadow: plants, the fence and the sheep, back to front
      const items = [
        ...plants.map((p, i) => ({ y: p.y, draw: () => {
          if (p.kind !== 'flower') return drawPlant(ctx, i, wrapX(p.x, world.meadow), p.y, time, -1)
          const img = flowerFrame(scenery.flowers[p.variant], ((time + p.phase) * 1000) / 60)
          ctx.drawImage(img, Math.round(wrapX(p.x, world.meadow)), p.y - img.height)
        } })),
        { y: groundY, draw: () => ctx.drawImage(outside(sprites.fence), Math.round(road.at(fenceX, slid)), groundY - sprites.fence.height + 1) },
        ...road.items({ slid, time, lit, look, cottages: !!daily }).map((item) => ({ y: item.y, draw: () => item.draw(ctx) })),
      ]
      if (daily) {
        for (const item of daily.items()) items.push({ y: item.y, draw: () => item.draw(ctx) })
        // your dog, at the back of the flock (and well away once the wolf's out)
        if (!game.feast) {
          rested = cam() === walked ? rested + 1 : 0
          walked = cam()
          const looks = dogArt()
          const pic = (rested < 6 ? looks.walk[Math.floor(time / 11) % 2] : looks.sit)[1]
          const x = Math.round(W * (W < 200 ? 0.02 : 0.1))
          const foot = Math.round(groundY + (H - groundY) * 0.62)
          items.push({ y: 0, draw: () => {
            ctx.fillStyle = grassShade('#3f8a2a')
            ctx.fillRect(x + 4, foot, pic.width - 8, 1)
          } })
          items.push({ y: foot, draw: () => ctx.drawImage(pic, x, foot + 1 - pic.height) })
        }
      } else if (flockArt) {
        for (const item of farm.items(mine.level)) items.push({ y: item.y, draw: () => item.draw(ctx) })
        for (const s of meadowSheep) {
          const x = Math.round(s.x)
          items.push({
            y: 0, // shadows lie under everyone
            draw: () => {
              const shadow = Math.max(6, 18 - Math.round(s.y / 3))
              ctx.fillStyle = grassShade('#3f8a2a')
              ctx.fillRect(x + 16 - Math.floor(shadow / 2), s.line, shadow, 1)
            },
          })
          items.push({
            y: s.line + 0.5, // in front of a fence on the same line
            draw: () => {
              // in the air: mid-stride; just landed: standing
              const mood = s.air ? 'walking' : s.landed ? 'idle' : s.mood
              const frame = frameOf(farm.artFor(flockArt, s), s.breed, s.dir, mood, s.air ? 0 : time)
              ctx.drawImage(frame, x, s.line - FEET - Math.round(s.y) - petLift(s))
            },
          })
        }
      }
      items.sort((a, b) => a.y - b.y).forEach((item) => item.draw())
      if (!daily) {
        for (const s of meadowSheep) farm.drawHeart(ctx, s, s.x + 16, s.line - FEET)
        farm.drawHeart(ctx, farm.dog, farm.dog.x + 17, farm.dog.line - 25)
      }
      weather.drawShade(ctx, sky)
      weather.drawFall(ctx, time)

      return true
    }

    const stop = fixedLoop(update, draw)

    return () => {
      cancelled = true
      unwatch()
      unwatchFarm()
      unwatchClimate()
      window.removeEventListener('pointerdown', onTap)
      clearTimeout(nameTimer)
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
      <canvas ref={lampRef} className="pasture__lamps" />
      <span ref={nameRef} className="pasture__name" hidden />
    </div>
  )
}
