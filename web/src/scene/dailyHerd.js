// The daily, acted out on the meadow behind the questions.
//
//  Herd answer   you walk back to your flock and more sheep run in to join it
//                (more for a more popular answer)
//  Stray answer  you wander away from the flock and the zipper on your sheep
//                costume opens (more for a rarer answer), showing the wolf inside
//  End of day    the wolf bursts out of the costume. It snaps up a few sheep
//                in the flock first, then the rest scatter and it runs down
//                stragglers until it has eaten its share (how many depends on
//                how much wolf is showing); it gets fatter with every one. The
//                sheep that get away run clean off the meadow (the ones on the
//                hills behind too, see Pasture.jsx), leaving the wolf alone,
//                still hungry, looking around for more.
import { MAX_FAT, costumeFrame, fatFrame } from './wolf'
import { FEET, frameOf, nextMood, randomBreed } from './flockArt'

// flock states -> the animation each one plays (see flockArt.js)
const MOOD_OF = { walk: 'walking', look: 'idle', sniff: 'sniff', graze: 'eating' }
const STATE_OF = { walking: 'walk', idle: 'look', sniff: 'sniff', eating: 'graze' }
const ROWS = 4
const SHEEP_SPEED = 0.45
const PLAYER_SPEED = 0.5
const UNZIP_SPEED = 0.004 // costume fraction per step (a full unzip takes ~4s)
const CHOMP_STEPS = 22
const HUNT_SPEED = 1.9 // the wolf on the hunt: faster than any sheep
const FLEE_SPEED = [1.05, 1.4] // sheep that get away
const STRAGGLER_SPEED = 0.55 // the ones the wolf will catch
// of the sheep it eats, about this share are caught before the flock scatters
const PACK_SHARE = 0.6
const OFF = 8 // how far past the edge of the meadow fleeing sheep run
export const packCount = (eaten) => (eaten <= 1 ? eaten : Math.ceil(eaten * PACK_SHARE))

const arrived = (a) => Math.abs(a.x - a.tx) < 0.01

export function drawMarker(g, x, y) {
  g.fillStyle = '#1e1b26'
  g.fillRect(x - 4, y - 1, 9, 1)
  g.fillRect(x - 4, y, 1, 1)
  g.fillRect(x + 4, y, 1, 1)
  for (let i = 0; i < 4; i++) {
    g.fillStyle = '#1e1b26'
    g.fillRect(x - 4 + i, y + i, 1, 1)
    g.fillRect(x + 4 - i, y + i, 1, 1)
    g.fillStyle = '#ffd23a'
    if (3 - i > 0) g.fillRect(x - 3 + i, y + i, 7 - 2 * i, 1)
  }
  g.fillStyle = '#1e1b26'
  g.fillRect(x, y + 4, 1, 1)
}

// ---- the daily on the meadow ----------------------------------------------

export function createDailyHerd({ world, wolfArt, flockArt, rand, from = [] }) {
  const between = (a, b) => a + rand() * (b - a)
  let geo
  let flock = []
  let player
  let pile = null // where the costume was left
  let puffs = []
  let queue = []
  let task = null
  let shown = null
  let time = 0
  // the wolf is out for the feast: 'run' as it happens, 'gone' after a reload
  // (every sheep has already fled). The meadow's background sheep follow it.
  let panic = false
  // the flock is a loose group around a centre that drifts across the meadow
  const herd = { cx: 0, tcx: 0, retarget: 0 }

  function layout(w) {
    const { W, H, groundY } = w
    const gap = Math.max(3, Math.floor((H - groundY - 4) / (ROWS + 1)))
    const lines = Array.from({ length: ROWS }, (_, r) => groundY + 1 + r * gap)
    const front = Math.min(H - 2, groundY + 1 + ROWS * gap)
    geo = { W, H, lines, front, minX: -6, maxX: W - 28 }
    herd.cx = herd.tcx = Math.round(W * 0.5) - 16
  }
  layout(world)

  const clampX = (x) => Math.max(geo.minX, Math.min(geo.maxX, x))
  // the flock grazes all over the meadow, not bunched up on one side
  const spread = () => geo.W * 0.46
  const spotNear = () => clampX(herd.cx + between(-1, 1) * spread())
  const randomLine = () => geo.lines[Math.floor(rand() * geo.lines.length)]
  // you stray towards whichever side of the flock has more room
  const awayX = (rarity) => {
    const side = herd.cx + 16 < geo.W / 2 ? 1 : -1
    const edge = side > 0 ? geo.maxX : geo.minX
    const start = herd.cx + side * (spread() + 6)
    return Math.round(clampX(start + (edge - start) * (0.25 + 0.75 * rarity)))
  }

  const newSheep = (x) => ({
    x,
    tx: x,
    line: randomLine(),
    tline: 0,
    dir: rand() < 0.5 ? 1 : -1,
    breed: randomBreed(rand, flockArt),
    state: 'graze',
    timer: Math.floor(between(60, 400)),
    phase: Math.floor(rand() * 48),
    delay: 0,
    moving: false,
  })

  const newPlayer = (x) => ({ x, tx: x, dir: 1, f: 0, mode: 'sheep', fat: 0, chomp: 0, prowl: 0, moving: false, line: geo.front })

  // jump straight to a target (first load, or after a resize)
  function snap(t) {
    const eaten = t.feast ? t.eaten : 0
    flock = []
    // after the feast the ones that got away are long gone
    if (eaten === 0) for (let i = 0; i < t.herd; i++) flock.push(newSheep(spotNear()))
    panic = eaten > 0 ? 'gone' : false
    const x = t.wolf > 0 && !t.feast ? awayX(t.lastRarity ?? 0.5) : clampX(herd.cx)
    player = newPlayer(x)
    player.f = t.wolf
    if (t.wolf >= 0.999 || (t.feast && t.eaten > 0)) {
      player.mode = 'wolf'
      player.fat = Math.min(MAX_FAT, Math.ceil(eaten / 2.5))
      pile = { x, dir: player.dir }
    }
    queue = []
    task = null
  }

  // ---- tasks, run one after another ----
  const walkTo = (getX) => ({
    start: () => (player.tx = clampX(getX())),
    step: () => arrived(player),
  })

  // the wolf trots back into the middle of the flock before the feast
  const sneakIn = () => ({
    start() {
      player.tx = clampX(herd.cx)
      player.sneaking = true
    },
    step() {
      if (!arrived(player)) return false
      player.sneaking = false
      return true
    },
  })

  const wait = (steps) => ({ step: () => --steps <= 0 })

  const spawn = (n) => ({
    start() {
      for (let k = 0; k < n; k++) {
        // run in from the nearer edge to a spot in the flock
        const fromLeft = herd.cx + 16 < geo.W / 2 ? rand() < 0.75 : rand() < 0.25
        const s = newSheep(fromLeft ? -34 - k * 6 : geo.W + 4 + k * 6)
        s.tx = spotNear()
        s.state = 'walk'
        s.running = true // newcomers run in, then settle down to walk
        s.timer = 99999
        s.delay = k * 18
        flock.push(s)
      }
    },
    step: () => flock.every((s) => s.state !== 'walk' || s.timer < 99999),
  })

  const reveal = () => {
    player.mode = 'wolf'
    player.f = 1
    pile = { x: player.x, dir: player.dir }
    puff(player.x + 16, player.line - 14, 30)
  }

  const unzip = (target, speed = UNZIP_SPEED) => ({
    step() {
      player.f = Math.min(target, player.f + speed)
      if (player.f < target) return false
      if (target >= 0.999 && player.mode === 'sheep') reveal()
      return true
    },
  })

  // the wolf eats `eaten` sheep: first in the flock, then the ones running away
  const feast = (eaten) => {
    let stage = 'burst'
    let toPack = 0
    let prey = null
    let pause = 0
    const eat = () => {
      puff(prey.x + 16, prey.line - 12, 22)
      flock = flock.filter((s) => s !== prey)
      player.fat = Math.min(MAX_FAT, Math.ceil(++player.eaten / 2.5))
      prey = null
    }
    const nearest = (list) => list.reduce((a, b) => (Math.abs(a.x - player.x) < Math.abs(b.x - player.x) ? a : b))
    // the hunt: run at the prey (even a moving one), stop with the head over it, chomp
    const hunt = () => {
      if (player.chomp > 0) {
        if (--player.chomp === 0) eat()
        return false
      }
      const side = prey.x < player.x ? 14 : -14
      player.tx = clampX(prey.x + side)
      if (Math.abs(player.x - player.tx) > 2.5) return false
      player.x = player.tx
      player.dir = prey.x < player.x ? -1 : 1
      prey.state = 'look' // caught
      prey.tx = prey.x
      prey.timer = 99999
      prey.delay = 0
      player.chomp = CHOMP_STEPS
      return false
    }
    const scatter = () => {
      // the ones still to be eaten are the slowest, nearest the wolf
      const byNear = [...flock].sort((a, b) => Math.abs(a.x - player.x) - Math.abs(b.x - player.x))
      const stragglers = new Set(byNear.slice(0, eaten - player.eaten))
      for (const s of flock) {
        const away = s.x + 16 >= player.x + 16 ? 1 : -1
        const edge = away > 0 ? geo.W + OFF : -32 - OFF // right off the meadow
        s.state = 'walk'
        s.running = true
        s.fled = true
        s.timer = 99999
        s.delay = Math.floor(between(0, 14))
        s.tline = randomLine()
        if (stragglers.has(s)) {
          s.straggler = true
          s.speed = STRAGGLER_SPEED
          s.tx = clampX(s.x + (edge - s.x) * between(0.25, 0.45)) // tires out partway
        } else {
          s.speed = between(...FLEE_SPEED)
          s.tx = edge
        }
      }
    }
    return {
      step() {
        if (stage === 'burst') {
          if (eaten === 0 && player.mode === 'sheep') return true
          // any wolf showing at all bursts out
          if (player.mode === 'sheep') {
            player.f = Math.min(1, player.f + 0.02)
            if (player.f < 1) return false
            reveal()
          }
          player.eaten = 0
          player.hunting = true
          panic = 'run'
          toPack = Math.min(packCount(eaten), flock.length)
          // the flock freezes in fright, staring at the wolf
          for (const s of flock) {
            s.state = 'look'
            s.timer = 99999
            s.tx = s.x
            s.dir = player.x > s.x ? 1 : -1
          }
          pause = 40
          stage = 'pack'
          return false
        }
        if (pause > 0) return --pause < 0
        if (stage === 'pack') {
          if (!prey && player.eaten >= toPack) {
            stage = 'chase'
            scatter()
            return false
          }
          prey ??= nearest(flock)
          return hunt()
        }
        if (stage === 'chase') {
          if (!prey) {
            const left = flock.filter((s) => s.straggler)
            if (player.eaten >= eaten || !left.length) {
              stage = 'done'
              // any left over run off too
              for (const s of left) {
                s.straggler = false
                s.speed = between(...FLEE_SPEED)
                s.tx = s.x + 16 >= player.x + 16 ? geo.W + OFF : -32 - OFF
              }
              player.hunting = false
              player.tx = clampX(geo.W * 0.5 - 16)
              return false
            }
            prey = nearest(left)
          }
          return hunt()
        }
        return arrived(player)
      },
    }
  }

  // after the feast the wolf is still hungry: it keeps glancing about, eyeing
  // the sheep that got away, and now and then pads a few steps after them
  function prowl() {
    if (player.moving || --player.prowl > 0) return
    if (rand() < 0.25) {
      player.tx = clampX(player.x + between(-48, 48))
      player.prowl = Math.floor(between(20, 50))
      return
    }
    const survivor = flock.length && rand() < 0.4 ? flock[Math.floor(rand() * flock.length)] : null
    player.dir = survivor ? (survivor.x < player.x ? -1 : 1) : -player.dir
    // a quick double-take now and then, otherwise a longer stare
    player.prowl = Math.floor(rand() < 0.3 ? between(12, 24) : between(40, 110))
  }

  function puff(x, y, n) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2
      puffs.push({ x, y, vx: Math.cos(a) * between(0.3, 1), vy: Math.sin(a) * between(0.2, 0.7) - 0.3, life: between(25, 50) })
    }
  }

  const move = (a, v) => {
    const dx = a.tx - a.x
    a.moving = Math.abs(dx) > v
    if (a.moving) {
      a.x += Math.sign(dx) * v
      a.dir = Math.sign(dx)
    } else a.x = a.tx
  }

  function updateSheep(s) {
    if (s.delay > 0) {
      s.delay--
      return
    }
    if (s.state === 'walk') {
      move(s, s.speed ?? (s.running ? SHEEP_SPEED * 2.4 : SHEEP_SPEED))
      if (s.tline) s.line += Math.sign(s.tline - s.line) * Math.min(0.15, Math.abs(s.tline - s.line))
      if (!s.moving && (!s.tline || s.line === s.tline)) {
        s.state = 'look' // walking -> idle (the ones that got away cower)
        s.running = false
        s.speed = undefined
        s.timer = Math.floor(between(60, 260))
      }
      return
    }
    if (s.fled || --s.timer > 0) return
    // wandered too far from the flock: walk back
    if (Math.abs(s.x - herd.cx) > spread() + 8) {
      s.state = 'walk'
      s.tx = spotNear()
      s.tline = 0
      s.timer = 0
      return
    }
    // idle -> walking or sniff, sniff -> eating, eating -> idle
    const next = nextMood(MOOD_OF[s.state], rand)
    s.state = STATE_OF[next.mood]
    s.timer = next.steps
    if (s.state === 'walk') {
      s.tx = spotNear()
      s.tline = rand() < 0.5 ? randomLine() : 0
      s.timer = 0
    } else if (s.state === 'look' && rand() < 0.5) s.dir *= -1
  }

  // ---- public ----
  return {
    setTarget(t) {
      if (!shown) {
        const fresh = !t.feast && t.wolf === 0 && t.herd <= 3
        if (fresh) {
          // the meadow sheep you were watching gather into your flock
          player = newPlayer(from[1]?.x ?? herd.cx)
          player.tx = clampX(herd.cx)
          flock = Array.from({ length: t.herd }, (_, i) => {
            const s = newSheep(from[0] && i === 0 ? from[0].x : rand() < 0.5 ? -34 - i * 10 : geo.W + 4 + i * 10)
            s.state = 'walk'
            s.tx = spotNear()
            return s
          })
        } else snap(t)
        shown = t
        return
      }
      if (t.herd > shown.herd) queue.push(walkTo(() => herd.cx), spawn(t.herd - shown.herd))
      if (t.wolf > shown.wolf + 1e-6) queue.push(walkTo(() => awayX(t.lastRarity ?? 0.5)), unzip(t.wolf))
      // night falls, the wolf sneaks into the middle of the flock, then bursts out
      if (t.feast && !shown.feast) queue.push(wait(150), sneakIn(), feast(t.eaten))
      shown = t
    },

    /** false, 'run' (the wolf just burst out) or 'gone' (every sheep has fled). */
    get panic() {
      return panic
    },

    relayout(w) {
      layout(w)
      if (shown) snap(shown)
    },

    update() {
      time++
      if (!task && queue.length) {
        task = queue.shift()
        task.start?.()
      }
      if (task && task.step()) task = null

      // the flock's centre wanders slowly while nothing else is going on
      if (--herd.retarget <= 0) {
        herd.tcx = clampX(between(geo.W * 0.4, geo.W * 0.6) - 16)
        herd.retarget = Math.floor(between(900, 1800))
      }
      if (!task) herd.cx += Math.sign(herd.tcx - herd.cx) * Math.min(0.08, Math.abs(herd.tcx - herd.cx))

      if (player.mode === 'wolf' && shown?.feast && !task && !queue.length) prowl()
      move(player, player.hunting ? HUNT_SPEED : player.sneaking ? 1.1 : player.mode === 'wolf' ? 1.2 - player.fat * 0.1 : PLAYER_SPEED)
      for (const s of flock) updateSheep(s)
      // the ones that fled are gone once they're off the meadow
      flock = flock.filter((s) => !s.fled || s.straggler || (s.x > -32 - OFF + 1 && s.x < geo.W + OFF - 1))
      for (const p of puffs) {
        p.x += p.vx
        p.y += p.vy
        p.vx *= 0.94
        p.vy *= 0.94
        p.life--
      }
      puffs = puffs.filter((p) => p.life > 0)
    },

    /** Things to draw, as { y, draw(ctx) } so they sort in with the meadow. */
    items() {
      const list = []
      for (const s of flock) {
        list.push({
          y: s.line,
          draw(g) {
            const mood = s.state === 'walk' && s.delay > 0 ? 'idle' : MOOD_OF[s.state]
            g.drawImage(frameOf(flockArt, s.breed, s.dir, mood, time, s.phase), Math.round(s.x), Math.round(s.line) - FEET)
          },
        })
      }
      if (pile) {
        const skin = wolfArt[pile.dir].skin
        list.push({ y: player.line - 0.5, draw: (g) => g.drawImage(skin, Math.round(pile.x), player.line - wolfArt.skinFeet) })
      }
      list.push({
        y: player.line,
        draw(g) {
          const x = Math.round(player.x)
          const art = wolfArt[player.dir]
          const step = Math.floor(time / 8) % 2 // a bounce while trotting
          let top
          if (player.mode === 'wolf') {
            top = player.line - wolfArt.feet
            if (player.chomp) {
              // head down on the sheep, bobbing as it chews
              g.drawImage(fatFrame(art.fat, player.fat), x, top + (Math.floor(player.chomp / 6) % 2))
            } else if (player.moving && player.fat === 0) g.drawImage(art.run[Math.floor(time / 8) % art.run.length], x, top)
            else if (player.moving) {
              // too full to stretch out: a heavy waddle
              g.drawImage(fatFrame(art.fat, player.fat), x, top - step)
            } else g.drawImage(fatFrame(art.fat, player.fat), x, top)
          } else {
            top = player.line - wolfArt.costumeFeet
            g.drawImage(costumeFrame(art.costume, player.f), x, top - (player.moving ? step : 0))
          }
          drawMarker(g, x + 16, top - 2 + (Math.floor(time / 24) % 2))
        },
      })
      list.push({
        y: Infinity,
        draw(g) {
          g.fillStyle = '#ffffff'
          for (const p of puffs) {
            const size = p.life > 22 ? 2 : 1
            g.fillRect(Math.round(p.x), Math.round(p.y), size, size)
          }
        },
      })
      return list
    },
  }
}
