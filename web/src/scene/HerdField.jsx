// The farm you visit from the title screen: a field by the Cliffs of Moher. The
// mouse is your crook and Shep runs to it; the sheep run from Shep. Bring them
// all home to the stone fold (the rules: herding.js, the painting: foldArt.js).
// It's midday when you come, as it is on the title, and the sun goes down over
// the sea as they go in. Clicking Shep tells him to stay, or to come on again;
// clicking a sheep pets it; clicking the grass whistles, and he barks.
import { useEffect, useRef } from 'react'
import { fixedLoop } from '../effects/pixelCanvas'
import * as sfx from '../audio/sfx'
import { loadBirdFrames } from './bird'
import { lightFor } from './daylight'
import { createFarm, nameOf, petLift } from './farm'
import { dogArt, myDog } from './dogStore'
import { climateNow, grassShade, inSeason, outside } from './climate'
import { drawFlag, drawPennant, drawPlant, drawTree } from './plants'
import { cloudFor, createWeatherArt } from './weatherArt'
import { isStill } from '../daily/moves'
import { farmArt, rainbow } from './farmArt'
import { FEET, frameOf, loadFlockArt } from './flockArt'
import { HAY, RACK, TROUGH, boulder, bunting, crook, crookCursor, fieldTop, foldPieces, gateFor, gateposts, horizon, paintFarm } from './foldArt'
import { createHerding } from './herding'
import { homeArt, smoke, washing } from './homeArt'
import { hash, seeded } from './pixels'
import { flowerFrame, halved, loadScenery, peakOf } from './scenery'
import { makeSprites } from './sprites'
import { loadWolfArt } from './wolf'
import { skiesFor } from './world'
import './HerdField.css'

const KEYS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
const PET_STEPS = 50
const NOON = 2 // times of day, as in world.js
const SUNSET = 5
const TAP_PX = 8 // moved less than this between down and up: a tap, not a drag

/** Who's out in the field: yours, some strays (one more each round), and the ram. */
function flockOf(colors, level, round, W) {
  const [least, most] = W < 200 ? [5, 8] : [7, 14]
  const mine = colors.slice(-(most - 1)).map((color) => ({ breed: 'sheep', color }))
  const strays = Math.max(0, Math.min(most, Math.max(least, mine.length + 1) + round - 1) - mine.length - 1)
  return [...mine, ...Array.from({ length: strays }, () => ({ breed: 'sheep' })), { breed: 'ram', gold: level >= 7 }]
}

/**
 * `sheep`: the colours you've won, `level`: your rank, `round`: 1, 2, 3...
 * Tells `onCount(in, of)` as they go in, `onStay(staying)`, and
 * `onDone({ seconds, of, chased, width })` when the gate shuts.
 */
export default function HerdField({ sheep: colors, level, round, onCount, onStay, onDone }) {
  const ref = useRef(null)
  const tintRef = useRef(null)
  const landRef = useRef(null)
  const nameRef = useRef(null)
  const shoutRef = useRef(null)
  const tell = useRef({})
  useEffect(() => {
    tell.current = { onCount, onStay, onDone }
  }, [onCount, onStay, onDone])

  useEffect(() => {
    const cnv = ref.current
    const ctx = cnv.getContext('2d')
    const farm = createFarm({ rand: Math.random }) // (for the dyed wool and the hearts)
    const art = farmArt()
    const home = homeArt()
    const sprites = makeSprites()
    const stick = crook()
    let scenery = null
    let flockArt = null
    let wolfArt = null
    let birdArt = null
    let gone = false
    let time = 0
    let scale = 2
    let W = 0
    let H = 0
    let top = 0
    let sea = 0
    let game = null
    let view = null
    let weather = null
    let skies = null
    let pieces = null
    let gate = null
    let arc = null
    let rocks = []
    let plants = []
    let clouds = []
    let gulls = []
    let dust = []
    let flies = []
    let castles = []
    let spots = null // where the house and the things round it stand
    let sky = NOON
    let skyTarget = NOON
    let shut = 0 // steps since the last one went in
    let chased = 0
    let point = null // where the crook is held down: { x, y, id, moved, who }
    let touching = false
    let nameTimer
    let shoutTimer
    let lastBaa = 0
    const held = new Set()

    const layout = () => {
      // the title's pixels, or a bit smaller where the field would be cramped
      scale = Math.max(2, Math.min(Math.round(window.innerHeight / 270), Math.floor(window.innerWidth / 128)))
      W = Math.ceil(window.innerWidth / scale)
      H = Math.ceil(window.innerHeight / scale)
      cnv.width = W
      cnv.height = H
      cnv.style.width = `${W * scale}px`
      cnv.style.height = `${H * scale}px`
      ctx.imageSmoothingEnabled = false
      top = fieldTop(H)
      sea = horizon(H)
      game = createHerding({ W, H, top, flock: flockOf(colors, level, round, W), round, rand: Math.random })
      const { fold } = game
      shut = 0
      chased = 0
      sky = skyTarget = NOON
      const wide = W >= 200
      const at = { x: wide ? Math.round(W * 0.07) : -6, y: top + (wide ? 12 : 9) }
      spots = {
        house: at,
        things: wide
          ? [
              { what: 'turf', x: at.x - 25, y: at.y + 1 },
              { what: 'churn', x: at.x + 81, y: at.y + 1 },
              { what: 'kennel', x: at.x + 94, y: at.y + 1 },
              ...(W > 400 ? [{ what: 'fleeces', x: at.x + 123, y: at.y }] : []),
            ]
          : [],
      }
      view = paintFarm(W, H, fold, wide ? { x: at.x + home.door.x, y: at.y } : null, game.rocks)
      weather = createWeatherArt({ W, H, horizon: sea + 2, ground: top, calm: isStill() })
      const grass = view.field.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data
      const onDirt = (x, y) => [0, 3, 6, 9].some((d) => { const i = (Math.min(H - 1, y) * W + Math.min(W - 1, x + d)) * 4; return grass[i] > grass[i + 1] })
      // (in the season's colours, now it's known where the bare earth is)
      view.field = inSeason(view.field)
      view.cliffs = view.cliffs.map((c) => inSeason(c, { grass: true }))
      skies = skiesFor(W, sea + 2)
      const ring = foldPieces(fold)
      pieces = { ...ring, floor: inSeason(ring.floor, { grass: true }), back: outside(inSeason(ring.back)), front: outside(inSeason(ring.front)) }
      gate = gateFor(fold.gap * 2 - 6)
      arc = level >= 6 ? rainbow(Math.round(Math.min(W * 0.7, sea * 2.4))) : null
      rocks = game.rocks.map((r, i) => ({ ...r, img: boulder(r.r, i + round) }))
      const rand = seeded(40 + round)
      const flowers = scenery?.flowers ?? []
      plants = Array.from({ length: Math.ceil((W * (H - top)) / 1500) }, () => ({
        x: Math.round(rand() * W),
        y: Math.round(top + 16 + rand() * (H - top - 18)),
        kind: level >= 4 && rand() < 0.45 ? 'shamrock' : 'flower',
        variant: Math.floor(rand() * Math.max(1, flowers.length)),
        phase: Math.floor(rand() * 4000),
      })).filter((p) => (p.y > top + 30 || p.x > W * 0.5) && !onDirt(p.x, p.y - 1) && Math.hypot((p.x - fold.x) / (fold.rx + 14), (p.y - fold.y) / (fold.ry + 18)) > 1 && !rocks.some((r) => Math.hypot(r.x - p.x, r.y - p.y) < r.r + 6))
      clouds = Array.from({ length: 2 * Math.max(3, Math.ceil(W / 70)) }, (_, i) => ({ dull: i % 2 === 1, sprite: sprites.clouds[i % sprites.clouds.length], x: rand() * W, y: Math.round(rand() * sea * 0.62) - 2, speed: 0.03 + rand() * 0.05 }))
      gulls = Array.from({ length: W < 200 ? 1 : 3 }, (_, i) => ({ x: rand() * W, y: sea * (0.3 + rand() * 0.4), dir: i % 2 ? 1 : -1, phase: rand() * 300 }))
      flies = Array.from({ length: Math.ceil(W / 14) }, () => ({ x: rand() * W, y: top + rand() * (H - top), phase: rand() * 400 }))
      dust = []
      // your castles: the squat one on the cliffs, like O'Brien's Tower
      const all = [...(scenery?.castles ?? [])].sort((a, b) => a.width - b.width)
      castles = all.length ? [{ img: halved(all[Math.floor(all.length / 2)]), x: view.tower.x, y: view.tower.y }] : []
      applyLight()
      tell.current.onCount?.(0, game.sheep.length)
    }

    // the light on the land (the sky, the sun and the clouds are painted as they change)
    const applyLight = () => {
      const light = lightFor(Math.min(3.6, skyTarget)) // (any redder and the track glows, and you can't tell whose wool is whose)
      cnv.style.filter = skyTarget === NOON ? '' : 'saturate(1.08) brightness(0.98)' // (noon is just as the title has it)
      tintRef.current.style.backgroundColor = light.tint
      landRef.current.style.backgroundColor = light.land
    }

    // ---------- the crook ----------

    const label = (el, text, x, y, ms) => {
      el.textContent = text
      el.hidden = false
      el.style.left = `${Math.max(70, Math.min(window.innerWidth - 70, x * scale))}px`
      el.style.top = `${y * scale}px`
      return setTimeout(() => (el.hidden = true), ms)
    }
    const nameTag = (text, x, y) => {
      clearTimeout(nameTimer)
      nameTimer = label(nameRef.current, text, x, y, 1300)
    }
    const shout = (text, x, y) => {
      clearTimeout(shoutTimer)
      const el = shoutRef.current
      shoutTimer = label(el, text, x, y, 1400)
      el.style.animation = 'none' // (from the start again)
      void el.offsetWidth
      el.style.animation = ''
    }

    const at = (e) => ({ x: e.clientX / scale, y: e.clientY / scale })
    const whoIsAt = ({ x, y }) => {
      // Shep first: he's small, and usually right under the crook
      const { dog } = game
      if (Math.abs(x - dog.x) <= 17 && y <= dog.y + 5 && y >= dog.y - 28) return { s: dog, tall: 25, dog: true }
      return game.sheep
        .map((s) => ({ s, name: nameOf(s), tall: 24 }))
        .filter(({ s, tall }) => Math.abs(x - s.x) <= 13 && y <= s.y + 3 && y >= s.y - tall)
        .sort((a, b) => b.s.y - a.s.y)[0]
    }
    // each sheep has its own voice, and is heard from where it's standing
    const panOf = (x) => (x / W - 0.5) * 1.4
    const voiceOf = (s) => ({ who: s.color && nameOf(s), kind: s.breed === 'ram' ? 'ram' : undefined, pan: panOf(s.x) })
    const toggleStay = () => {
      const { dog } = game
      const stay = game.toggleStay()
      sfx.callShep(stay ? 'stay' : 'comeby')
      sfx.woof({ wait: 0.75, pan: panOf(dog.x) })
      nameTag(stay ? `Stay, ${myDog().name}!` : `Come on, ${myDog().name}!`, dog.x, dog.y - 43)
      tell.current.onStay?.(stay)
    }
    const tap = (p, who) => {
      if (who?.dog) return toggleStay()
      if (who) {
        who.s.pet = PET_STEPS
        sfx.baa(voiceOf(who.s))
        return nameTag(who.name, who.s.x, who.s.y - who.tall - 12)
      }
      if (game.done || game.dog.bark > 0) return
      game.whistle()
      sfx.callShep()
      sfx.woof({ wait: 0.55, pan: panOf(game.dog.x) })
    }
    const onMove = (e) => {
      if (e.pointerType !== 'mouse' && point?.id !== e.pointerId) return
      const p = at(e)
      if (point) {
        if (Math.hypot(e.clientX - point.cx, e.clientY - point.cy) > TAP_PX) point.moved = true
        point.x = p.x
        point.y = p.y
        if (touching && !point.moved) return
      }
      game.follow(p.x, p.y)
    }
    const onDown = (e) => {
      if (e.button !== 0 || point) return
      const p = at(e)
      touching = e.pointerType !== 'mouse'
      point = { ...p, id: e.pointerId, cx: e.clientX, cy: e.clientY, moved: false, who: whoIsAt(p) }
      if (touching) cnv.setPointerCapture(e.pointerId)
      if (!point.who) game.follow(p.x, p.y)
    }
    const onUp = (e) => {
      if (!point || e.pointerId !== point.id) return
      if (e.type === 'pointerup' && !point.moved) tap(point, point.who)
      point = null
    }
    const onKey = (e) => {
      if (e.key === ' ' && !(e.target instanceof Element && e.target.closest('button'))) {
        e.preventDefault()
        if (e.type === 'keydown' && !e.repeat) toggleStay()
        return
      }
      if (!KEYS[e.key]) return
      e.preventDefault()
      if (e.type === 'keydown') held.add(e.key)
      else held.delete(e.key)
    }

    // ---------- each step ----------

    const update = () => {
      time++
      if (!game || !flockArt) return
      if (held.size) {
        let { x, y } = game.aim
        for (const k of held) {
          x += KEYS[k][0] * 2.4
          y += KEYS[k][1] * 2.4
        }
        game.follow(Math.max(0, Math.min(W, x)), Math.max(top, Math.min(H, y)))
      }
      const { came, together, news } = game.update()
      const { fold, dog, sheep } = game
      if (came.length) {
        const count = sheep.filter((s) => s.in).length
        tell.current.onCount?.(count, sheep.length)
        skyTarget = NOON + (SUNSET - NOON) * (count / sheep.length)
        applyLight()
        sfx.climb(count / sheep.length)
        shout(together > 1 ? `${together} together!` : count === sheep.length ? 'Last one!' : 'Good lad!', fold.x, fold.y - fold.ry - 6)
        for (const s of came) s.pet = 26 // a skip as it goes in
        if (time - lastBaa > 20) {
          lastBaa = time
          sfx.baa(voiceOf(came[0]))
        }
      }
      if (news === 'wolf') {
        sfx.howl()
        shout(`A wolf! Send ${myDog().name}!`, W / 2, top + 26)
      }
      if (news === 'chased') {
        chased++
        sfx.growl({ pan: panOf(dog.x) })
        shout(`${myDog().name} saw him off!`, dog.x, dog.y - 37)
      }
      if (news === 'boo') {
        for (const [i, s] of sheep.slice(0, 3).entries()) sfx.baa({ ...voiceOf(s), wait: i * 0.16, level: 0.28 })
        shout('He scattered them!', W / 2, top + 26)
      }
      if (game.done && ++shut === 40) {
        sfx.joined()
        sfx.woof()
        for (const s of [...sheep, dog]) s.pet = PET_STEPS
        tell.current.onDone?.({ seconds: Math.max(1, Math.round(game.steps / 60)), of: sheep.length, chased, width: W })
      }
      if (game.done && shut > 60 && shut % 80 === 0) sheep[Math.floor(Math.random() * sheep.length)].pet = PET_STEPS
      sky += Math.sign(skyTarget - sky) * Math.min(0.012, Math.abs(skyTarget - sky))
      // dust behind whoever's running
      for (const a of [...sheep.filter((s) => s.running && !s.in), ...(dog.still ? [] : [dog]), ...(game.wolf ? [game.wolf] : [])])
        if (Math.random() < 0.12) dust.push({ x: a.x - (a.dir ?? 1) * 9, y: a.y, age: 0 })
      for (const d of dust) d.age++
      dust = dust.filter((d) => d.age < 26)
      for (const c of clouds) {
        c.x += c.speed * (0.6 + climateNow().wind * 2.5)
        if (c.x > W + 4) c.x = -c.sprite[0].width
      }
      for (const b of gulls) {
        b.x += b.dir * 0.35
        if (b.x < -24 || b.x > W + 24) b.dir *= -1
      }
    }

    // ---------- drawing ----------

    // something with a picture for each time of day, crossfaded
    const toned = (pics, x, y) => {
      const i = Math.min(pics.length - 2, Math.floor(sky))
      ctx.drawImage(pics[i], x, y)
      ctx.globalAlpha = sky - i
      ctx.drawImage(pics[i + 1], x, y)
      ctx.globalAlpha = 1
    }
    const disc = (cx, cy, r, colour) => {
      ctx.fillStyle = colour
      for (let y = -r; y <= r; y++) {
        const half = Math.round(Math.sqrt(r * r - y * y))
        ctx.fillRect(cx - half, cy + y, half * 2 + 1, 1)
      }
    }
    // it starts up where the title has it and goes down into the sea
    const sunAt = () => {
      const t = Math.min(1.15, (sky - NOON) / (SUNSET - NOON))
      return { x: Math.round(W * (0.72 + 0.17 * t)), y: Math.round(sea * (0.3 + 0.62 * t * t)), t }
    }
    const drawSun = () => {
      const { x, y, t } = sunAt()
      const low = Math.max(0, Math.min(1, (sky - 3) / 2))
      const r = Math.round(6 + low * 5)
      const [glow, rim, core] = low > 0.75 ? ['#ff8a40', '#ffb040', '#ffe070'] : low > 0.25 ? ['#ffc070', '#ffd880', '#fff0b0'] : ['#fff8d0', '#fffbe0', '#ffffff']
      ctx.globalAlpha = 0.25
      disc(x, y, r + 6, glow)
      ctx.globalAlpha = 0.45
      disc(x, y, r + 3, glow)
      ctx.globalAlpha = 1
      disc(x, y, r, rim)
      disc(x, y, r - 2, core)
      return { x, r, low, t }
    }

    // by day, and more and more in the evening's light
    const evening = ([day, dusk], y, low) => {
      ctx.drawImage(day, 0, y)
      if (low <= 0) return
      ctx.globalAlpha = low
      ctx.drawImage(dusk, 0, y)
      ctx.globalAlpha = 1
    }

    const drawSea = (sun) => {
      evening(view.water, sea, sun.low)
      const deep = top - sea
      // little waves, and the low sun's path over them
      for (let i = 0; i < W / 9; i++) {
        const beat = Math.floor((time + i * 53) / 110)
        const y = 2 + Math.floor(hash(i, beat, 91) * (deep - 3))
        ctx.fillStyle = y < deep * 0.4 ? '#c4e4f8' : '#8cc8f0'
        ctx.fillRect(Math.floor(hash(i, beat, 92) * W), sea + y, 3 + Math.floor((y / deep) * 5), 1)
      }
      if (sun.low <= 0) return
      ctx.globalAlpha = sun.low
      for (let y = 1; y < deep; y += 2) {
        const half = sun.r * (0.7 + (y / deep) * 0.9)
        const beat = Math.floor((time + y * 17) / 24)
        const x = Math.round(sun.x - half * (0.6 + 0.4 * hash(y, beat, 93)))
        ctx.fillStyle = y % 4 === 1 ? '#fff0a8' : '#ffc860'
        ctx.fillRect(x, sea + y, Math.round(half * (1 + 0.8 * hash(y, beat, 94))), 1)
      }
      ctx.globalAlpha = 1
    }

    const shadow = (x, y, half) => {
      ctx.fillStyle = grassShade('#2f8a22')
      ctx.fillRect(Math.round(x) - half, Math.round(y) - 1, half * 2, 2)
    }

    const draw = () => {
      if (!view) return true
      const { fold, dog, wolf } = game
      ctx.clearRect(0, 0, W, H)
      toned(skies, 0, 0)
      if (arc) {
        ctx.globalAlpha = 0.55
        ctx.drawImage(arc, Math.round(W * 0.5 - arc.width / 2), sea + 4 - arc.height)
        ctx.globalAlpha = 1
      }
      const sun = drawSun()
      weather.drawSky(ctx, time, sky)
      const dull = climateNow().gloom > 0.35
      for (const c of clouds) if (dull || !c.dull) toned(cloudFor(c.sprite), Math.round(c.x), c.y)
      drawSea(sun)
      evening(view.cliffs, 0, sun.low)
      // the waves breaking at the foot of the cliffs
      ctx.fillStyle = '#ffffff'
      for (const s of view.surf)
        for (let x = s.from; x < s.to; x += 4) {
          const up = hash(x, Math.floor((time + hash(x, 1, 95) * 90) / 45), 96)
          if (up > 0.3) ctx.fillRect(x, s.y - (up > 0.85 ? 1 : 0), 4, 1)
          if (up > 0.6) ctx.fillRect(x + 1, s.y + 1, 3, 1)
        }
      for (const c of castles) ctx.drawImage(outside(c.img), Math.round(c.x - c.img.width / 2), c.y - c.img.height)
      for (const c of castles) drawPennant(ctx, c.x - c.img.width / 2 + peakOf(c.img).x, c.y - c.img.height + peakOf(c.img).y, time)
      weather.drawFog(ctx, time, sea * 0.45, top - sea * 0.4, sky, 0.7)
      if (birdArt)
        for (const b of gulls) {
          const fly = birdArt[b.dir].fly
          ctx.drawImage(fly[Math.floor((time + b.phase) / 7) % fly.length], Math.round(b.x), Math.round(b.y + Math.sin((time + b.phase) / 50) * 5))
        }
      ctx.drawImage(view.field, 0, 0)

      // Three passes, so nothing lies over what it shouldn't: shadows on the
      // grass, then everything standing on it from the back to the front (by
      // where its feet are), then what's in the air over them all
      const shadows = []
      const items = []
      const above = []
      const put = (y, paint) => items.push({ y, paint })
      // The fold counts as standing on its middle line. Behind that and outside
      // it: hidden by its wall. In front and outside: over it. Inside: between
      // its back wall and its front one.
      const BACK = fold.y - 0.5
      const FRONT = fold.y - 0.05
      const within = (y) => fold.y - 0.4 + 0.3 * Math.max(0, Math.min(1, (y - fold.y + fold.ry) / (fold.ry * 2)))
      const depthOf = (a) => {
        // (it only changes place with a neighbour once it's clearly past it, or
        // two side by side would flicker)
        if (a.depth == null || Math.abs(a.depth - a.y) > 1.5) a.depth = a.y
        return ((a.x - fold.x) / fold.rx) ** 2 + ((a.y - fold.y) / fold.ry) ** 2 < 1 ? within(a.depth) : a.depth
      }
      // the title's fence, along the edge of the cliff (it stops at the fold)
      const rail = sprites.fence
      for (let x = -4; x < W; x += rail.width) put(top + 1, () => ctx.drawImage(outside(rail), x, top + 6 - rail.height))
      // the shepherd's home (run down until your rank does it up), and his things
      const { house } = home
      const base = house.day.height
      put(spots.house.y, () => {
        if (level >= 3) smoke(ctx, spots.house.x + home.smoke.x, spots.house.y - base, time)
        ctx.drawImage(outside(level < 3 ? house.old : sky > 3.6 || climateNow().dark ? house.evening : house.day), spots.house.x, spots.house.y - base)
      })
      for (const p of spots.things) {
        const img = p.what === 'fleeces' ? washing(time) : home[p.what]
        shadows.push([p.x + img.width / 2, p.y, Math.round(img.width / 2) - 1])
        put(p.y, () => ctx.drawImage(img, p.x, p.y - img.height + 1))
      }
      if (W >= 200) {
        put(top + 9, () => drawFlag(ctx, spots.house.x - 4, top + 10, time, 1, 62))
        put(top + 8, () => drawTree(ctx, 0, W * 0.955, top + 10, time))
      }
      if (level >= 5) put(top + 10, () => ctx.drawImage(outside(art.cross), Math.round(W * (W < 200 ? 0.9 : W > 400 ? 0.482 : 0.44)), top + 10 - art.cross.height))
      for (const [i, p] of plants.entries())
        put(p.y, () => {
          if (p.kind === 'shamrock') return ctx.drawImage(art.shamrocks[Math.floor((time + p.phase) / 40) % 2], p.x, p.y - 6)
          if (!scenery?.flowers.length) return drawPlant(ctx, i, p.x, p.y, time)
          const img = flowerFrame(scenery.flowers[p.variant], ((time + p.phase) * 1000) / 60)
          ctx.drawImage(img, p.x, p.y - img.height)
        })
      for (const r of rocks) {
        shadows.push([r.x + 2, r.y + 1, r.r])
        put(r.y, () => ctx.drawImage(outside(r.img), Math.round(r.x - r.img.width / 2), r.y - r.img.height + 3))
      }

      const fx = fold.x - pieces.cx
      const fy = fold.y - pieces.cy
      const lit = (game.done && shut > 40) || climateNow().dark > 0
      // bunting, from poles stood behind the back wall
      put(BACK - 0.1, () => {
        const poles = [-0.8, 0, 0.8].map((k) => ({ x: Math.round(fold.x + k * fold.rx), foot: Math.round(fold.y - fold.ry * (k ? 0.6 : 1) - 4), y: Math.round(fold.y - fold.ry * (k ? 0.6 : 1) - (k ? 35 : 29)) }))
        for (const p of poles) {
          ctx.fillStyle = '#3b2a1a'
          ctx.fillRect(p.x - 1, p.y - 1, 4, p.foot - p.y + 1)
          ctx.fillStyle = '#a87b4c'
          ctx.fillRect(p.x, p.y, 2, p.foot - p.y - 1)
        }
        bunting(ctx, poles[0].x + 1, poles[0].y + 1, poles[1].x, poles[1].y + 1, 4, time)
        bunting(ctx, poles[1].x + 1, poles[1].y + 1, poles[2].x, poles[2].y + 1, 4, time)
      })
      put(BACK, () => {
        ctx.drawImage(pieces.floor, fx, fy)
        ctx.drawImage(pieces.back, fx, fy)
      })
      const inFold = (img, x, foot) => put(within(foot), () => ctx.drawImage(img, Math.round(fold.x + x * fold.rx - img.width / 2), Math.round(foot) - img.height))
      inFold(RACK, -0.12, fold.y - fold.ry + 15)
      inFold(HAY, 0.5, fold.y - fold.ry * 0.82 + 12)
      if (fold.rx > 55) inFold(TROUGH, -0.6, fold.y - fold.ry * 0.5 + 6)
      put(FRONT, () => {
        ctx.drawImage(pieces.front, fx, fy)
        if (game.done && shut > 14) ctx.drawImage(gate, Math.round(fold.x - gate.width / 2), fold.y + fold.ry - 13)
        const post = gateposts[lit ? 1 : 0]
        const foot = fold.y + fold.ry + 2
        for (const side of [-1, 1]) ctx.drawImage(post, Math.round(fold.x + side * (fold.gap + 1) - 5), foot - post.height)
      })

      if (flockArt) {
        for (const s of game.sheep) {
          if (depthOf(s) === s.depth) shadows.push([s.x, s.y, 10])
          put(depthOf(s), () => {
            const mood = s.pet > 0 ? 'idle' : s.moving ? 'walking' : s.mood === 'walking' ? 'idle' : s.mood
            const bound = s.running && !s.in ? Math.round(Math.abs(Math.sin((time + s.phase) / 5)) * 2.4) : 0
            ctx.drawImage(frameOf(farm.artFor(flockArt, s), s.breed, s.dir, mood, Math.floor(time * (s.running ? 2.2 : 1)), s.phase), Math.round(s.x - 16), Math.round(s.y - FEET - petLift(s) - bound))
          })
          above.push(() => {
            if (s.scare > 0.75 && !s.in && !(s.pet > 0)) {
              // "!"
              ctx.fillStyle = '#2a1d3a'
              ctx.fillRect(Math.round(s.x) - 2, Math.round(s.y) - 34, 4, 8)
              ctx.fillStyle = '#ffd23a'
              ctx.fillRect(Math.round(s.x) - 1, Math.round(s.y) - 33, 2, 3)
              ctx.fillRect(Math.round(s.x) - 1, Math.round(s.y) - 29, 2, 2)
            }
            farm.drawHeart(ctx, s, s.x, s.y - 24)
          })
        }
        shadows.push([dog.x, dog.y, 10])
        put(depthOf(dog), () => {
          // (told to stay: down low, watching them, as a collie does)
          const looks = dogArt()
          const running = Math.hypot(dog.vx, dog.vy) > 1.1
          const pic =
            dog.pet > 0
              ? looks[Math.floor(time / 6) % 2 ? 'wag' : 'stand']
              : dog.stay
                ? looks.lie
                : dog.still > 50
                  ? looks.sit
                  : dog.still > 2
                    ? looks.stand
                    : running
                      ? looks.run[Math.floor(time / 7) % 2]
                      : looks.walk[Math.floor(time / 10) % 2]
          const img = pic[dog.dir]
          const x = Math.round(dog.x - img.width / 2)
          const y = Math.round(dog.y - img.height - petLift(dog) - (dog.bark > 18 ? 2 : 0))
          ctx.drawImage(img, x, y)
          if (dog.bark > 4) {
            // the bark, as three little lines off his nose
            ctx.fillStyle = '#ffffff'
            const nose = dog.dir > 0 ? x + img.width + 2 : x - 6
            const out = Math.floor((28 - dog.bark) / 5) * dog.dir
            for (const [dy, w] of [[0, 3], [4, 4], [8, 3]]) ctx.fillRect(nose + out, y + dy, w, 1)
          }
        })
        above.push(() => {
          if (dog.stay) {
            // a little sign over him while he's waiting: ||
            const sy = Math.round(dog.y) - 38 + (Math.floor(time / 30) % 2)
            ctx.fillStyle = '#2a1d3a'
            ctx.fillRect(Math.round(dog.x) - 6, sy, 12, 10)
            ctx.fillRect(Math.round(dog.x) - 1, sy + 10, 2, 2)
            ctx.fillStyle = '#fff6d8'
            ctx.fillRect(Math.round(dog.x) - 5, sy + 1, 10, 8)
            ctx.fillStyle = '#e84a2e'
            ctx.fillRect(Math.round(dog.x) - 3, sy + 3, 2, 4)
            ctx.fillRect(Math.round(dog.x) + 1, sy + 3, 2, 4)
          }
          farm.drawHeart(ctx, dog, dog.x, dog.y - 25)
        })
      }
      if (wolf && wolfArt) {
        shadows.push([wolf.x, wolf.y, 11])
        put(depthOf(wolf), () => {
          const run = wolfArt[wolf.dir].run
          ctx.drawImage(run[Math.floor(time / (wolf.state === 'flee' ? 5 : 11)) % run.length], Math.round(wolf.x - 16), Math.round(wolf.y - wolfArt.feet))
        })
      }
      for (const d of dust)
        above.unshift(() => {
          ctx.globalAlpha = 0.8 * (1 - d.age / 26)
          ctx.fillStyle = '#f0e4b8'
          const size = 2 + Math.floor(d.age / 9)
          ctx.fillRect(Math.round(d.x), Math.round(d.y - d.age / 5) - size, size, size)
          ctx.globalAlpha = 1
        })

      for (const at of shadows) shadow(...at)
      items.sort((a, b) => a.y - b.y)
      for (const i of items) i.paint()
      for (const paint of above) paint()

      // lantern light and fireflies, once they're home
      if (lit)
        for (const side of [-1, 1]) {
          ctx.globalAlpha = 0.16 + 0.05 * Math.sin(time / 9 + side)
          disc(Math.round(fold.x + side * (fold.gap + 1)), fold.y + fold.ry - 20, 15, '#ffd23a')
          ctx.globalAlpha = 1
        }
      if (sky > 4)
        for (const f of flies) {
          const glow = Math.sin((time + f.phase) / 34)
          if (glow < 0.1) continue
          ctx.fillStyle = glow > 0.6 ? '#fff6a0' : '#ffd23a'
          const size = glow > 0.8 ? 2 : 1
          ctx.fillRect(Math.round(f.x + Math.sin((time + f.phase) / 90) * 12), Math.round(f.y + Math.sin((time + f.phase * 2) / 60) * 6), size, size)
        }
      weather.drawShade(ctx, sky)
      weather.drawFall(ctx, time)
      // on a phone there's no pointer, so the crook is drawn by your finger
      const by = touching ? point : held.size ? game.aim : null
      if (by) ctx.drawImage(stick, Math.round(by.x - 4), Math.round(by.y - 32))
      return true
    }

    Promise.all([loadScenery(), loadFlockArt(), loadWolfArt(), loadBirdFrames()])
      .then(([land, flock, wolf, bird]) => {
        if (gone) return
        scenery = land
        flockArt = flock
        wolfArt = wolf
        birdArt = bird
        layout()
      })
      .catch((err) => console.error('[farm] could not load the art:', err))

    // (a phone's address bar sliding away also counts as a resize: only start
    // over when the field really is another shape)
    let resizeTimer
    const onResize = () => {
      clearTimeout(resizeTimer)
      resizeTimer = setTimeout(() => {
        if (!view) return
        if (Math.ceil(window.innerWidth / scale) !== W || Math.abs(window.innerHeight / scale - H) > 40) layout()
      }, 200)
    }

    const root = document.documentElement
    root.style.setProperty('--crook', crookCursor())
    root.classList.add('is-herding')
    const onWindow = [['pointermove', (e) => game && onMove(e)], ['pointerup', onUp], ['pointercancel', onUp], ['keydown', (e) => game && onKey(e)], ['keyup', onKey], ['resize', onResize]]
    for (const [type, fn] of onWindow) window.addEventListener(type, fn)
    const down = (e) => game && onDown(e)
    cnv.addEventListener('pointerdown', down)
    const stop = fixedLoop(update, draw)
    return () => {
      gone = true
      stop()
      for (const t of [nameTimer, shoutTimer, resizeTimer]) clearTimeout(t)
      root.classList.remove('is-herding')
      for (const [type, fn] of onWindow) window.removeEventListener(type, fn)
      cnv.removeEventListener('pointerdown', down)
    }
  }, [colors, level, round])

  return (
    <div className="herd-field" aria-hidden="true">
      <canvas ref={ref} />
      <div ref={tintRef} className="pasture__tint" />
      <div ref={landRef} className="pasture__land-glow" />
      <span ref={nameRef} className="pasture__name" hidden />
      <span ref={shoutRef} className="herd-field__shout panel-text" hidden />
    </div>
  )
}
