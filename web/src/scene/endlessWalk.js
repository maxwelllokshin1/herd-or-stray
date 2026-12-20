// Unlimited, acted out on the meadow: a calm walk that never stops until the
// game does. The camera keeps walking to the right (Pasture.jsx scrolls the
// countryside past by `camera`), and the landscape changes every few
// questions (biomes.js).
//
//  Herd answer   new sheep run in from behind and fall in, following you
//  Stray answer  your costume opens a little more. You don't wander off: you
//                keep slipping between the sheep, trying to blend in with the
//                crowd so nobody notices the wolf inside.
//  The very end  the walk stops, night falls, the wolf bursts out and eats
//                every last sheep. It gets fatter with each one.
import { MAX_FAT, costumeFrame, fatFrame } from './wolf'
import { FEET, frameOf, randomBreed } from './flockArt'
import { drawMarker } from './dailyHerd'

const ROWS = 4
const PACE = 0.3 // how fast the walk goes: art px per step (60 steps a second)
const MAX_SHOWN = 36 // more sheep than this are in the count, not on screen
const UNZIP_SPEED = 0.003
const HUNT_SPEED = 1.9
const PANIC_SPEED = [0.8, 1.25]

export function createEndlessWalk({ world, wolfArt, flockArt, rand, from = [] }) {
  const between = (a, b) => a + rand() * (b - a)
  let geo
  let cam = 0
  let pace = 0
  let time = 0
  let flock = []
  let player
  let pile = null // the costume left on the grass
  let puffs = []
  let shown = null
  let end = null // the feast: { stage, wait, prey, eaten, total }
  let panic = false

  function layout(w) {
    const { W, H, groundY } = w
    const gap = Math.max(3, Math.floor((H - groundY - 4) / (ROWS + 1)))
    geo = { W, H, top: groundY + 1 + gap * 0.5, gap, anchor: Math.round(W * 0.5) - 16 }
  }
  layout(world)

  const yOf = (row) => Math.round(geo.top + row * geo.gap)
  // the flock spreads out more as it grows, but always fits on screen
  const spread = () => Math.min(geo.W * 0.4, 16 + Math.min(flock.length, MAX_SHOWN) * 3)
  const home = () => cam + geo.anchor

  function newSheep(x) {
    return {
      x,
      row: Math.floor(rand() * ROWS),
      trow: 0,
      slot: between(-1, 1), // where in the flock it walks, as a share of the spread
      breed: randomBreed(rand, flockArt),
      phase: Math.floor(rand() * 48),
      state: 'follow',
      timer: Math.floor(between(200, 900)),
      dir: 1,
      moving: true,
      delay: 0,
    }
  }

  function newPlayer(x) {
    return { x, row: ROWS - 1.5, trow: ROWS - 1.5, slot: 0, f: 0, tf: 0, mode: 'sheep', fat: 0, chomp: 0, dir: 1, moving: true, weave: 0 }
  }

  function puff(x, y, n) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2
      puffs.push({ x, y, vx: Math.cos(a) * between(0.3, 1), vy: Math.sin(a) * between(0.2, 0.7) - 0.3, life: between(25, 50) })
    }
  }

  // jump straight to a target (a reload, or the screen changed size)
  function snap(t) {
    flock = []
    end = null
    pile = null
    player = newPlayer(home())
    player.f = player.tf = t.wolf
    if (t.end) {
      // after the feast: the wolf alone, full
      player.mode = 'wolf'
      player.fat = MAX_FAT
      pile = { x: player.x - 18, dir: 1 }
      panic = 'gone'
      pace = 0
      end = { stage: 'done', wait: 0 }
      return
    }
    panic = false
    pace = PACE
    for (let i = 0; i < Math.min(t.herd, MAX_SHOWN); i++) flock.push(newSheep(0))
    for (const s of flock) {
      s.x = player.x + s.slot * spread()
      s.row = s.trow = Math.floor(rand() * ROWS)
    }
  }

  // newcomers run in from behind (the left) and fall in with the flock
  function join(n) {
    const room = Math.max(0, MAX_SHOWN - flock.length)
    for (let k = 0; k < Math.min(n, room); k++) {
      const s = newSheep(cam - 34 - k * 10)
      s.delay = k * 14
      s.running = true
      flock.push(s)
    }
  }

  function reveal() {
    player.mode = 'wolf'
    player.f = 1
    pile = { x: player.x, dir: player.dir }
    puff(player.x + 16, yOf(player.row) - 14, 30)
  }

  // ---- the walk ----

  function walkPlayer() {
    // weave about inside the flock: a new spot every few seconds, and now and
    // then a different row, so you're never the one out in front
    if (--player.weave <= 0) {
      player.slot = between(-0.45, 0.45)
      if (rand() < 0.6) player.trow = between(0.5, ROWS - 1)
      player.weave = Math.floor(between(150, 400))
    }
    const target = home() + player.slot * spread()
    const v = pace + Math.max(-0.2, Math.min(0.35, (target - player.x) * 0.02))
    player.x += v
    player.moving = Math.abs(v) > 0.04
    if (player.moving) player.dir = v > 0 ? 1 : -1
    player.row += Math.sign(player.trow - player.row) * Math.min(0.012, Math.abs(player.trow - player.row))
    player.f += Math.sign(player.tf - player.f) * Math.min(UNZIP_SPEED, Math.abs(player.tf - player.f))
  }

  function walkSheep(s) {
    if (s.delay > 0) {
      s.delay--
      s.x += pace // waiting just off screen
      return
    }
    if (s.state === 'graze') {
      // stopped for a mouthful: the flock walks on without it for a moment
      s.moving = false
      if (--s.timer <= 0 || s.x < cam - 20) {
        s.state = 'follow'
        s.running = true
        s.timer = Math.floor(between(400, 1400))
      }
      return
    }
    const target = player.x + s.slot * spread()
    const gap = target - s.x
    const v = pace + Math.max(-0.25, Math.min(s.running ? 1.1 : 0.45, gap * 0.02))
    s.x += v
    s.moving = Math.abs(v) > 0.04
    if (s.moving) s.dir = v > 0 ? 1 : -1
    if (Math.abs(gap) < 3) s.running = false
    if (s.trow === s.row && rand() < 0.002) s.trow = Math.floor(rand() * ROWS)
    s.row += Math.sign(s.trow - s.row) * Math.min(0.01, Math.abs(s.trow - s.row))
    if (pace > 0.1 && --s.timer <= 0 && !s.running) {
      s.state = 'graze'
      s.timer = Math.floor(between(50, 150))
    }
  }

  // ---- the very end: the wolf eats them all ----

  function feast() {
    if (end.stage === 'stop') {
      // the walk slows to a stop and the flock bunches up around you
      if (pace > 0 || --end.wait > 0) return
      end.stage = 'burst'
      return
    }
    if (end.stage === 'burst') {
      player.f = Math.min(1, player.f + 0.02)
      if (player.f < 1) return
      reveal()
      panic = 'run'
      // the flock freezes in fright, staring at the wolf
      for (const s of flock) {
        s.state = 'look'
        s.moving = false
        s.dir = player.x > s.x ? 1 : -1
      }
      end.stage = 'freeze'
      end.wait = 45
      return
    }
    if (end.stage === 'freeze') {
      if (--end.wait > 0) return
      for (const s of flock) s.state = 'panic'
      end.stage = 'eat'
      return
    }
    if (end.stage === 'eat') {
      if (player.chomp > 0) {
        if (--player.chomp === 0) {
          puff(end.prey.x + 16, yOf(end.prey.row) - 12, 22)
          flock = flock.filter((s) => s !== end.prey)
          end.eaten++
          player.fat = Math.min(MAX_FAT, Math.ceil((end.eaten / end.total) * MAX_FAT))
          end.prey = null
        }
        return
      }
      if (!flock.length) {
        end.stage = 'done'
        panic = 'gone'
        return
      }
      end.prey ??= flock.reduce((a, b) => (Math.abs(a.x - player.x) < Math.abs(b.x - player.x) ? a : b))
      const prey = end.prey
      const side = prey.x < player.x ? 14 : -14
      const tx = prey.x + side
      const dx = tx - player.x
      player.moving = Math.abs(dx) > 2.5
      player.row += Math.sign(prey.row - player.row) * Math.min(0.06, Math.abs(prey.row - player.row))
      if (player.moving) {
        player.x += Math.sign(dx) * Math.min(HUNT_SPEED, Math.abs(dx))
        player.dir = Math.sign(dx)
        return
      }
      // caught: head down on it. The more it has eaten, the quicker it gulps.
      player.dir = prey.x < player.x ? -1 : 1
      prey.state = 'look'
      prey.moving = false
      player.chomp = Math.max(8, 20 - end.eaten)
      return
    }
    // done: still hungry, it glances about
    player.moving = false
    if (--end.wait <= 0) {
      player.dir = -player.dir
      end.wait = Math.floor(between(50, 140))
    }
  }

  // sheep in a panic run back and forth, trapped on the screen
  function panicSheep(s) {
    if (s.state !== 'panic') return
    if (s.tx == null || Math.abs(s.tx - s.x) < 2) {
      // away from the wolf if they can, anywhere else if they're cornered
      const away = s.x > player.x ? 1 : -1
      s.tx = Math.max(cam + 2, Math.min(cam + geo.W - 34, s.x + away * between(20, 90) * (rand() < 0.8 ? 1 : -1)))
      s.trow = Math.floor(rand() * ROWS)
      s.speed = between(...PANIC_SPEED)
    }
    const dx = s.tx - s.x
    s.x += Math.sign(dx) * Math.min(s.speed, Math.abs(dx))
    s.dir = Math.sign(dx) || s.dir
    s.moving = true
    s.row += Math.sign(s.trow - s.row) * Math.min(0.04, Math.abs(s.trow - s.row))
  }

  // ---- public ----
  return {
    setTarget(t) {
      if (!shown) {
        snap({ ...t, herd: t.end ? t.herd : Math.min(t.herd, 2) })
        // the meadow sheep you were watching fall in with you first
        if (!t.end && from[0] && flock[0]) flock[0].x = cam + from[0].x
        if (!t.end && t.herd > 2) join(t.herd - 2)
        shown = t
        return
      }
      if (t.herd > shown.herd && !t.end) join(t.herd - shown.herd)
      player.tf = t.end ? player.tf : t.wolf
      if (t.end && !shown.end) end = { stage: 'stop', wait: 150, prey: null, eaten: 0, total: Math.max(1, flock.length) }
      shown = t
    },

    /** How far the walk has gone, for scrolling the countryside. */
    get camera() {
      return cam
    },

    /** false, 'run' (the wolf just burst out) or 'gone' (the feast is over). */
    get panic() {
      return panic
    },

    relayout(w) {
      const before = geo.anchor
      layout(w)
      // keep everyone where they were on screen
      const shift = geo.anchor - before
      player.x += shift
      for (const s of flock) s.x += shift
      if (pile) pile.x += shift
    },

    update() {
      time++
      pace = end ? Math.max(0, pace - 0.004) : Math.min(PACE, pace + 0.004)
      cam += pace
      if (!end || end.stage === 'stop') {
        walkPlayer()
        for (const s of flock) walkSheep(s)
      }
      if (end) {
        feast()
        for (const s of flock) panicSheep(s)
      }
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
      const at = (x) => Math.round(x - cam)
      for (const s of flock) {
        const y = yOf(s.row)
        if (at(s.x) < -40 || at(s.x) > geo.W + 8) continue
        list.push({
          y,
          draw(g) {
            const mood = s.state === 'graze' ? 'eating' : s.moving ? 'walking' : 'idle'
            // running sheep's legs go twice as fast
            const t = s.running || s.state === 'panic' ? time * 2 : time
            g.drawImage(frameOf(flockArt, s.breed, s.dir, mood, t, s.phase), at(s.x), y - FEET)
          },
        })
      }
      const py = yOf(player.row)
      if (pile) {
        const skin = wolfArt[pile.dir].skin
        list.push({ y: py - 0.5, draw: (g) => g.drawImage(skin, at(pile.x), py - wolfArt.skinFeet) })
      }
      let top = py
      list.push({
        y: py + 0.1,
        draw(g) {
          const x = at(player.x)
          const art = wolfArt[player.dir]
          const step = Math.floor(time / 8) % 2
          if (player.mode === 'wolf') {
            top = py - wolfArt.feet
            if (player.chomp) g.drawImage(fatFrame(art.fat, player.fat), x, top + (Math.floor(player.chomp / 6) % 2))
            else if (player.moving && player.fat === 0) g.drawImage(art.run[Math.floor(time / 8) % art.run.length], x, top)
            else if (player.moving) g.drawImage(fatFrame(art.fat, player.fat), x, top - step)
            else g.drawImage(fatFrame(art.fat, player.fat), x, top)
          } else {
            top = py - wolfArt.costumeFeet
            g.drawImage(costumeFrame(art.costume, player.f), x, top - (player.moving ? step : 0))
          }
        },
      })
      // the marker that says "this one's you" stays on top, even in the crowd
      list.push({ y: Infinity, draw: (g) => drawMarker(g, at(player.x) + 16, top - 2 + (Math.floor(time / 24) % 2)) })
      list.push({
        y: Infinity,
        draw(g) {
          g.fillStyle = '#ffffff'
          for (const p of puffs) {
            const size = p.life > 22 ? 2 : 1
            g.fillRect(Math.round(p.x - cam), Math.round(p.y), size, size)
          }
        },
      })
      return list
    },
  }
}
