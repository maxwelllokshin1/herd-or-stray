// Your farm, on the title screen's meadow: the sheep you've won (in their own
// colours, wandering with a ram), and what each rank brings (daily/ranks.js):
// your sheepdog, a cottage, shamrocks, a high cross, a rainbow, a golden ram. The
// meadow's sheep themselves are moved and drawn by Pasture.jsx; this chooses
// them and looks after the rest. Tap one to pet it.
import { SHEEP_COLORS } from '../friends/puffs'
import { tinted } from '../friends/art'
import { dogArt, myDog } from './dogStore'
import { farmArt, rainbow } from './farmArt'
import { homeArt, smoke } from './homeArt'
import { grassShade, outside } from './climate'
import { sprite } from './pixels'
import { FEET, MOODS } from './flockArt'

const DOG = { w: 33, h: 25, walk: 0.55 }
const HEART = sprite(['.kk.kk.', 'krrkrrk', 'krrrrrk', '.krrrk.', '..krk..', '...k...'], { k: '#2a1d3a', r: '#e84a2e' })
const PET_STEPS = 50 // how long a petted one hops and the heart floats up
const GOLD = '#ffcf3a'

/** Which sheep wander the meadow: [{ breed, color, gold }], as many as fit. */
export function residents({ sheep, level }, W, rand) {
  if (!sheep.length && level < 7) return null // nobody's yet: the usual two
  const room = Math.max(2, Math.min(7, Math.floor(W / 40)))
  const mine = [...sheep].sort(() => rand() - 0.5).slice(0, room - 1)
  return [...mine.map((color) => ({ breed: 'sheep', color })), { breed: 'ram', gold: level >= 7 }]
}

/** What a tapped sheep is called. */
export const nameOf = (s) => (s.color ? SHEEP_COLORS[s.color].name : s.gold ? 'The golden ram' : s.breed === 'ram' ? 'Old ram' : 'A stray sheep')

/** The part of its hop a petted animal is in: how many pixels up. */
export const petLift = (s) => (s.pet > 0 ? Math.round(Math.abs(Math.sin(((PET_STEPS - s.pet) / PET_STEPS) * Math.PI * 2)) * 7) : 0)

// Dyed wool, shared by everywhere there are sheep. Each animation is dyed the
// first time it's shown: all of them at once would hold up a frame.
const wool = new Map()
function dyed(flockArt, breed, dye) {
  const key = `${breed}${dye.fleece ?? dye.wool ?? dye}`
  if (!wool.has(key)) {
    const facing = (dir) => {
      const frames = {}
      for (const m of MOODS) {
        let made = null
        Object.defineProperty(frames, m, { get: () => (made ??= flockArt[breed][dir][m].map((f) => tinted(f, dye, f.width, dir < 0))) })
      }
      return frames
    }
    wool.set(key, { [breed]: { 1: facing(1), [-1]: facing(-1) } })
  }
  return wool.get(key)
}

export function createFarm({ rand }) {
  const art = farmArt()
  const home = homeArt()
  let arc = null
  let time = 0
  let place = { W: 0, H: 0, groundY: 0 }
  let shamrocks = []
  const dog = { x: 0, line: 0, dir: 1, mood: 'sit', timer: 120, pet: 0 }

  return {
    dog,

    /** The frames for one sheep: the usual ones, or in its own wool. */
    artFor(flockArt, s) {
      const dye = s.gold ? GOLD : s.color && s.color !== 'white' ? SHEEP_COLORS[s.color] : null
      if (!dye || !flockArt[s.breed]) return flockArt
      return dyed(flockArt, s.breed, dye)
    },

    layout({ W, H, groundY }) {
      place = { W, H, groundY }
      arc = rainbow(Math.round(Math.min(W * 0.95, H * 1.15)))
      dog.x = W * 0.3
      dog.line = Math.round(groundY + (H - groundY) * 0.5)
      shamrocks = Array.from({ length: Math.ceil(W / 26) }, () => ({ x: Math.round(rand() * W), y: Math.round(groundY + 6 + rand() * (H - groundY - 8)), phase: Math.floor(rand() * 80) }))
    },

    update() {
      time++
      if (dog.pet > 0) dog.pet--
      if (--dog.timer <= 0) {
        dog.mood = dog.mood === 'walk' ? ['sit', 'sit', 'lie', 'stand'][Math.floor(rand() * 4)] : 'walk'
        dog.timer = Math.floor(dog.mood === 'walk' ? 120 + rand() * 260 : 90 + rand() * 260)
        if (dog.mood === 'walk' && rand() < 0.5) dog.dir *= -1
      }
      if (dog.mood !== 'walk') return
      dog.x += dog.dir * DOG.walk
      if (dog.x < 0 || dog.x > place.W - DOG.w) {
        dog.x = Math.max(0, Math.min(place.W - DOG.w, dog.x))
        dog.dir *= -1
      }
    },

    /** Behind the mountains: the rainbow. */
    drawSky(ctx, level) {
      if (level < 6) return
      ctx.globalAlpha = 0.6
      ctx.drawImage(arc, Math.round(place.W * 0.36 - arc.width / 2), Math.round(place.H * 0.58 - arc.height))
      ctx.globalAlpha = 1
    },

    /** On the meadow: [{ y, draw(ctx) }], sorted in with the plants and the sheep. */
    items(level) {
      const { W, groundY } = place
      const out = []
      if (level >= 2) {
        const looks = dogArt()
        const wag = dog.pet > 0 ? looks[Math.floor(time / 6) % 2 ? 'wag' : 'stand'] : null
        const pic = wag ?? (dog.mood === 'walk' ? looks.walk[Math.floor(time / 12) % 2] : looks[dog.mood])
        out.push({
          y: 0, // shadows lie under everyone
          draw: (ctx) => {
            ctx.fillStyle = grassShade('#3f8a2a')
            ctx.fillRect(Math.round(dog.x) + 4, dog.line, DOG.w - 8, 1)
          },
        })
        out.push({
          y: dog.line,
          draw: (ctx) => {
            const img = pic[dog.dir]
            const x = Math.round(dog.x + (DOG.w - img.width) / 2)
            ctx.drawImage(img, x, dog.line - img.height - petLift(dog))
          },
        })
      }
      if (level >= 3) {
        const { day } = home.house
        // (on a phone, half off the side, so it leaves room for the fence)
        const x = W < 200 ? W - 46 : W - day.width - Math.max(3, Math.round(W * 0.03))
        const y = groundY + 3
        out.push({
          y, // where its walls stand, so what's further back goes behind it
          draw: (ctx) => {
            smoke(ctx, x + home.smoke.x, y - day.height, time, -1)
            ctx.drawImage(outside(day), x, y - day.height)
          },
        })
      }
      if (level >= 4) {
        for (const s of shamrocks) out.push({ y: s.y, draw: (ctx) => ctx.drawImage(art.shamrocks[Math.floor((time + s.phase) / 40) % 2], s.x, s.y - 6) })
      }
      if (level >= 5) out.push({ y: groundY + 0.1, draw: (ctx) => ctx.drawImage(outside(art.cross), Math.round(W * 0.24), groundY + 2 - art.cross.height) })
      return out
    },

    /** The heart over a petted animal. */
    drawHeart(ctx, s, x, top) {
      if (s.pet > 0) ctx.drawImage(HEART, Math.round(x - HEART.width / 2), Math.round(top - 8 - (PET_STEPS - s.pet) / 5))
    },

    /** Pets whoever is at (x, y) in the meadow, front one first. Returns { name, x, y, dog } or null. */
    petAt(sheep, level, x, y) {
      const near = [
        ...sheep.map((s) => ({ s, line: s.line, cx: s.x + 16, half: 16, tall: FEET, name: nameOf(s) })),
        ...(level >= 2 ? [{ s: dog, line: dog.line, cx: dog.x + DOG.w / 2, half: 15, tall: DOG.h, name: myDog().name, dog: true }] : []),
      ]
        .filter((n) => Math.abs(x - n.cx) <= n.half && y <= n.line + 2 && y >= n.line - n.tall - 3)
        .sort((a, b) => b.line - a.line)[0]
      if (!near || near.s.air) return null
      near.s.pet = PET_STEPS
      near.s.mood = near.dog ? 'sit' : 'idle'
      near.s.timer = 90
      return { name: near.name, x: near.cx, y: near.line - near.tall, dog: !!near.dog }
    },
  }
}
