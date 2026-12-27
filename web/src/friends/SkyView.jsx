// Friends mode's backdrop: the green down the hill from the title
// (partyField.js), with everyone's sheep, and the world's sheep (the NPCs, the
// popularity vote), all of them in flocks (flocks.js has the flocks' state
// machine):
//
//   start           everyone in one flock, walking together
//   reveal          each player's answer pops up over their sheep, with how
//                   common it is worldwide and whether that was what the
//                   round wanted (verdict.js). Then the flocks split up and
//                   come together: an answer away from the crowd sends its
//                   players off a new way with some sheep (as many as their
//                   score); an answer with the crowd brings sheep to them (as
//                   many as its popularity and score), breaking off other
//                   flocks if need be. One who didn't answer lags behind its
//                   flock, asleep (z)
//   survival round  every sheep is scared: the flocks stop and huddle,
//                   shaking; the ones in danger get a spotlight. For each one
//                   the wolf gets, it runs in from the nearer side, eats the
//                   sheep in its way one by one (getting fatter), then drags
//                   the player off. Next round they all come back, in a poof.
//                   A dog sent to guard someone sits by them; if the wolf comes
//                   for them, it chases him off instead.
//   Herd / Stray    the green flips between day (Herd) and night (Stray)
//   leaderboard     the crown flies down to whoever's in the lead
//
// Everything moves in steps, like pixel art. Purely decorative (the cards on
// top say the same things in words).
import { useEffect, useMemo, useRef, useState } from 'react'
import { loadScenery } from '../scene/scenery'
import { isStill } from '../daily/moves'
import { landKey, watchClimate } from '../scene/climate'
import { ART_PX, FIELD_AT, partyField } from './partyField'
import DogPicture from '../components/DogPicture'
import Puff from './Puff'
import { useFriendsArt } from './art'
import { sheetStyle, useSprites } from './sprites'
import { nextMood } from '../scene/flockArt'
import Sticker from '../daily/Sticker'
import { verdictFor } from './verdict'
import { emptyWorld, gapOf, places as placesOf, radiusOf, regroup, reunite, step, sync } from './flocks'
import './SkyView.css'

const FLOCK_TICK_MS = 600 // the flocks move on this often
const SCARED_PHASES = ['danger', 'survive', 'fate']
const RUN_PX_S = 90 // a sheep hurrying over to another flock
const WOLF_RUN_PX_S = 260 // the wolf, running in
const EAT_MS = 520 // ...gulping down a sheep on its way
const GRAB_MS = 350 // ...getting hold of the player
const FATE_MS = 8000 // how long the wolf has (TIMES.fate in api/src/friends/barn.js)
const FLEE_MS = 1700 // running from a sheepdog
const DOG_SCALE = 'var(--sprite-scale) * 0.85px' // (a dog's a bit smaller than a sheep)
const MAX_EATS = 3 // the most sheep it eats on its way to one player

const narrowOf = (size) => size.w < 640

/** The leaders: everyone on the top score (if anyone has scored). */
function leadersOf(players) {
  const top = Math.max(0, ...players.map((p) => p.score ?? 0))
  return top > 0 ? new Set(players.filter((p) => p.score === top).map((p) => p.seat)) : new Set()
}

const NPC_COLORS = ['white', 'cream', 'white', 'grey', 'white', 'cream', 'charcoal', 'white', 'cocoa']
// how many of the world's sheep: a few for each player (so a small room's
// meadow isn't crowded), fewer on a phone's smaller meadow
const npcCount = (size, players) => {
  const [each, least, most] = narrowOf(size) ? [4, 8, 26] : [5, 12, 36]
  return clamp(players * each, least, most)
}

/**
 * Where every player's puff is, its stickers and spotlights, for the barn as it
 * is. `movers`: where each sheep is (useMovers); `world`: the flocks.
 */
function layout(barn, movers, world, gone) {
  const spots = {}
  const marks = {} // seat -> its answer, over it
  const lights = []
  const glows = [] // a Stray round's lone wolves, in a warm spotlight
  const players = barn.players
  const result = barn.result
  const here = (seat) => {
    const m = movers[`p-${seat}`]
    return m
      ? { x: m.x, y: m.y, dx: m.dx + m.gx, dy: m.dy + m.gy, ms: m.ms, delay: m.delay, mood: m.mood, facing: m.facing, pop: m.pop, popKey: m.popKey }
      : { x: 50, y: 60, dx: 0, dy: 0, ms: 1, delay: 0, mood: 'idle', facing: 1 }
  }
  const sv = barn.survival
  if (sv && SCARED_PHASES.includes(barn.phase)) {
    const fate = Object.fromEntries((sv.result ?? []).map((r) => [r.seat, r]))
    for (const p of players) {
      const at = here(p.seat)
      if (!sv.seats.includes(p.seat)) spots[p.seat] = { ...at, mode: 'watch' }
      else if (gone.has(p.seat)) spots[p.seat] = { ...at, mode: 'taken' }
      else {
        const r = fate[p.seat]
        spots[p.seat] = { ...at, mode: r?.safe ? 'safe' : 'danger' }
        if (!r || !r.safe) lights.push({ key: p.seat, x: at.x, y: at.y })
        // what they're typing, live; what they locked in; then how it went
        const said = r?.answer ?? sv.said?.[p.seat]
        const draft = sv.drafts?.[p.seat]
        if (said) marks[p.seat] = { name: said, verdict: r ? { good: r.safe || r.savedBy?.length > 0, text: r.safe ? 'Safe!' : r.savedBy?.length ? 'Saved!' : 'Caught!' } : null, locked: true }
        else if (draft) marks[p.seat] = { name: draft, typing: true }
      }
    }
  } else if ((barn.phase === 'reveal' || barn.phase === 'board') && result) {
    const groupOf = {}
    for (const g of result.groups) for (const seat of g.seats) groupOf[seat] = g
    const label = barn.round?.label
    const shown = new Set() // one label per answer per flock (friends side by side share it)
    for (const p of players) {
      const g = groupOf[p.seat]
      const verdict = verdictFor(label, g)
      // only a rare Stray answer gets the lone wolf (on a Herd side it's no good thing)
      const lone = !!verdict?.lone
      const asleep = result.asleep.includes(p.seat)
      if (barn.phase === 'reveal') spots[p.seat] = { ...here(p.seat), mode: asleep ? 'asleep' : lone ? 'wolf' : 'judged' }
      const key = g && `${g.key}-${world.seatFlock[p.seat]}`
      if (g && !shown.has(key)) {
        shown.add(key)
        marks[p.seat] = { group: g.key, name: g.name, share: g.share, verdict }
      }
      if (lone && barn.phase === 'reveal') glows.push(p.seat)
    }
  }
  for (const p of players) {
    if (!spots[p.seat]) spots[p.seat] = { ...here(p.seat), mode: world.lag.has(p.seat) && barn.phase !== 'lobby' ? 'asleep' : 'graze' }
  }
  return { spots, marks, lights, glows }
}

/**
 * How far up (px) each answer goes so none sits on another: the lowest on
 * screen stays put, and any that would overlap one already placed moves up
 * above it. Sizes are guesses from the text (the labels aren't measured).
 */
const labelWidth = (chars, size) => chars * (narrowOf(size) ? 6.6 : 7.6) + 22
// how far (px) a label centred at x must slide to stay on screen
const onScreen = (x, w, size) => clamp(x, w / 2 + 4, size.w - w / 2 - 4) - x

function unstack(marks, spots, size, fixed = []) {
  const narrow = narrowOf(size)
  const boxes = Object.entries(marks)
    .map(([seat, m]) => {
      const s = spots[seat]
      if (!s) return null
      const text = Math.max(m.name.length + 5, m.verdict ? m.verdict.text.length + 2 : 0)
      return {
        seat,
        x: (s.x * size.w) / 100 + s.dx,
        // (a label sits on its sheep's head: the sheep is centred on its spot)
        y: (s.y * size.h) / 100 + s.dy - (narrow ? 14 : 18),
        w: labelWidth(text, size),
        h: (m.verdict ? (narrow ? 42 : 47) : narrow ? 26 : 30) + 10,
      }
    })
    .filter(Boolean)
    .sort((a, b) => b.y - a.y)
  const placed = [...fixed]
  const lift = {}
  const shift = {}
  for (const b of boxes) {
    shift[b.seat] = Math.round(onScreen(b.x, b.w, size))
    b.x += shift[b.seat]
    let bottom = b.y // the label's bottom edge
    for (let moved = true, guard = 0; moved && guard < 20; guard++) {
      moved = false
      for (const o of placed) {
        if (Math.abs(o.x - b.x) < (o.w + b.w) / 2 && bottom > o.top && bottom - b.h < o.bottom) {
          bottom = o.top
          moved = true
        }
      }
    }
    placed.push({ x: b.x, w: b.w, top: bottom - b.h, bottom })
    lift[b.seat] = Math.round(b.y - bottom)
  }
  return { lift, shift }
}

/** Where the main flock (the one with the most of the world's sheep) is, in px: its middle and top. */
function mainFlock(world, movers, size) {
  const f = Object.values(world.flocks).reduce((a, b) => (!a || b.npcs.length > a.npcs.length ? b : a), null)
  if (!f || !f.npcs.length) return null
  const ps = f.npcs.map((i) => movers[`npc-${i}`]).filter(Boolean).map((m) => ({ x: (m.x * size.w) / 100 + m.dx + m.gx, y: (m.y * size.h) / 100 + m.dy + m.gy }))
  if (!ps.length) return null
  return { x: ps.reduce((a, p) => a + p.x, 0) / ps.length, y: Math.min(...ps.map((p) => p.y)) }
}

// ---- the flocks ----


/** Does the herd fit there: all of it on the meadow and out from under the cards? */
function herdFits(c, R, size, cards) {
  const rx = (R / size.w) * 100
  const ry = ((R * 0.65) / size.h) * 100
  return [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]].every(([a, b]) => {
    const p = { x: c.x + a * rx, y: c.y + b * ry }
    return p.x >= ROAM.x0 && p.x <= ROAM.x1 && p.y >= ROAM.y0 && p.y <= ROAM.y1 && isClear(p, cards)
  })
}

/** The nearest place to `p` the herd fits (or, if it fits nowhere, the nearest open spot). */
function herdSpot(p, R, size, cards) {
  const c = { x: clamp(p.x, ROAM.x0, ROAM.x1), y: clamp(p.y, ROAM.y0, ROAM.y1) }
  if (herdFits(c, R, size, cards)) return c
  for (let r = 2; r <= 100; r += 2) {
    for (let k = 0; k < 16; k++) {
      const a = Math.PI / 2 + (k / 16) * 2 * Math.PI
      const q = { x: clamp(c.x + Math.cos(a) * r * 0.8, ROAM.x0, ROAM.x1), y: clamp(c.y + Math.sin(a) * r, ROAM.y0, ROAM.y1) }
      if (herdFits(q, R, size, cards)) return q
    }
  }
  return clearSpot(c, cards)
}


/**
 * The flocks (flocks.js), moving: every FLOCK_TICK_MS they walk on, and this
 * gives where each sheep should be, in px. They split up and come together
 * when a round's answers come in, stop and huddle while the wolf's about, and
 * all come back together for a new game.
 */
function useFlocks(barn, n, size, cards, moversRef) {
  const world = useRef(emptyWorld())
  const [spots, setSpots] = useState({})
  const latest = useRef({ barn, n, size, cards })
  latest.current = { barn, n, size, cards }
  const tickRef = useRef(null)

  useEffect(() => {
    // (the flocks work in px; these say where one fits, in px too)
    const fitsFor = (size, cards) => (x, y, r) => herdFits({ x: (x / size.w) * 100, y: (y / size.h) * 100 }, r, size, cards)
    const openFor = (size, cards) => (x, y, r) => {
      const p = herdSpot({ x: (x / size.w) * 100, y: (y / size.h) * 100 }, r, size, cards)
      return { x: (p.x * size.w) / 100, y: (p.y * size.h) / 100 }
    }
    let last = performance.now()
    let sized = latest.current.size
    const tick = () => {
      const { barn, n, size, cards } = latest.current
      const t = performance.now()
      const dt = Math.min(1.5, (t - last) / 1000)
      last = t
      const w = world.current
      if (sized.w !== size.w || sized.h !== size.h) {
        // the screen changed size: everything keeps its place on it
        for (const f of Object.values(w.flocks)) {
          f.x *= size.w / sized.w
          f.y *= size.h / sized.h
        }
        sized = size
      }
      const seats = barn.players.map((p) => p.seat)
      const home = openFor(size, cards)(size.w / 2, size.h * 0.6, radiusOf(n + seats.length, size))
      sync(w, seats, n, home, t)
      const scared = SCARED_PHASES.includes(barn.phase)
      if (!scared) step(w, dt, t, size, fitsFor(size, cards), openFor(size, cards))
      else if (barn.phase !== 'fate') {
        // (frozen to the spot, but never behind a card: you'd miss the wolf)
        for (const f of Object.values(w.flocks)) {
          const r = radiusOf(f.npcs.length + f.seats.length, size)
          if (!fitsFor(size, cards)(f.x, f.y, r)) Object.assign(f, openFor(size, cards)(f.x, f.y, r))
        }
      }
      setSpots(placesOf(w, size, scared))
    }
    tickRef.current = tick
    tick()
    const id = setInterval(tick, FLOCK_TICK_MS)
    return () => clearInterval(id)
  }, [])

  // a new game: everyone back together
  const game = barn.game
  const lastGame = useRef(game)
  useEffect(() => {
    if (lastGame.current === game) return
    lastGame.current = game
    reunite(world.current)
    tickRef.current?.()
  }, [game])

  // the answers are in: the flocks split up and come together
  const call = barn.phase === 'reveal' && barn.result ? `${barn.game}-${barn.round?.number}` : null
  useEffect(() => {
    if (!call) return
    const { barn, n, size } = latest.current
    const at = (key) => {
      const m = moversRef.current[key]
      return m ? { x: (m.x * size.w) / 100 + m.dx + m.gx, y: (m.y * size.h) / 100 + m.dy + m.gy } : null
    }
    // (a moment after the answers pop up)
    const id = setTimeout(() => {
      regroup(world.current, barn.result, n, performance.now(), size, at)
      tickRef.current?.()
    }, 1200)
    return () => clearTimeout(id)
  }, [call])

  return { spots, world: world.current }
}

// ---- the wolf ----

/**
 * The wolf's run for one player it caught: in from the nearer side, along the
 * way eating the world's sheep close to its path (up to MAX_EATS), then the
 * player, dragged back off that side. All in px. `taken`: sheep already eaten.
 */
function planRun(seat, k, pos, n, size, taken) {
  const p = pos(`p-${seat}`)
  if (!p) return null
  const side = p.x < size.w / 2 ? 'left' : 'right'
  const from = { x: side === 'left' ? -60 : size.w + 60, y: p.y }
  const vx = p.x - from.x
  const vy = p.y - from.y
  const L = Math.hypot(vx, vy) || 1
  const onWay = []
  for (let i = 0; i < n; i++) {
    if (taken.has(i)) continue
    const q = pos(`npc-${i}`)
    if (!q) continue
    const along = ((q.x - from.x) * vx + (q.y - from.y) * vy) / (L * L)
    const off = Math.abs((q.x - from.x) * vy - (q.y - from.y) * vx) / L
    if (along > 0.02 && along < 0.97 && off < 48) onWay.push({ i, along, x: q.x, y: q.y })
  }
  onWay.sort((a, b) => a.along - b.along)
  const eat = onWay.slice(0, MAX_EATS)
  for (const e of eat) taken.add(e.i)
  const delay = k * 500
  const path = [...eat.map((e) => ({ x: e.x, y: e.y, npc: e.i })), { x: p.x + (side === 'left' ? -20 : 20), y: p.y }]
  let ms = delay
  let at = from
  for (const w of path) {
    ms += (Math.hypot(w.x - at.x, w.y - at.y) / WOLF_RUN_PX_S) * 1000 + (w.npc != null ? EAT_MS : 0)
    at = w
  }
  ms += GRAB_MS
  // dragging off takes what time is left (slow, but done before the next round)
  const dragMs = clamp(FATE_MS - ms - 500, 1400, 3600)
  return { seat, side, from, path, delay, dragMs, exit: { x: side === 'left' ? -100 : size.w + 100, y: p.y } }
}

/** One of the wolf's runs (planRun), played out: it tells SkyView each sheep it eats and the player it grabs. */
function WolfRun({ run, player, you, dogs, onEat, onGrab, onChase }) {
  const wolf = useSprites()?.wolf
  const [st, setSt] = useState({ x: run.from.x, y: run.from.y, ms: 0, face: run.side === 'left' ? 1 : -1, mode: 'run', fat: 0 })
  const cb = useRef({ onEat, onGrab, onChase })
  cb.current = { onEat, onGrab, onChase }
  useEffect(() => {
    const timers = []
    const at = (ms, fn) => timers.push(setTimeout(fn, ms))
    let t = run.delay
    let pos = run.from
    let fat = 0
    for (const w of run.path) {
      const ms = Math.max(150, Math.round((Math.hypot(w.x - pos.x, w.y - pos.y) / WOLF_RUN_PX_S) * 1000))
      const face = w.x < pos.x ? -1 : 1
      at(t, () => setSt((s) => ({ ...s, x: w.x, y: w.y, ms, face, mode: 'run' })))
      t += ms
      if (w.npc != null) {
        const f = ++fat
        at(t, () => {
          cb.current.onEat(w.npc)
          setSt((s) => ({ ...s, mode: 'eat', fat: f }))
        })
        t += EAT_MS
      }
      pos = w
    }
    at(t, () => {
      if (!run.saved) cb.current.onGrab(run.seat)
      setSt((s) => ({ ...s, mode: 'grab' }))
    })
    t += GRAB_MS
    // (a dog on guard: he drops everything and runs for it)
    at(t, () => {
      if (run.saved) cb.current.onChase(run.seat)
      setSt((s) => ({ ...s, x: run.exit.x, y: run.exit.y, ms: run.saved ? FLEE_MS : run.dragMs, face: run.side === 'left' ? -1 : 1, mode: run.saved ? 'flee' : 'drag' }))
    })
    return () => timers.forEach(clearTimeout)
  }, [run])
  const standing = (st.mode === 'eat' || st.mode === 'grab') && wolf?.fat?.length
  const sheet = standing ? wolf.fat[Math.min(st.fat, wolf.fat.length - 1)] : wolf?.running
  const holding = !run.saved && (st.mode === 'grab' || st.mode === 'drag')
  return (
    <div
      className={`sky__wolfrun is-${st.mode}`}
      style={{ left: `${st.x}px`, top: `${st.y}px`, transitionDuration: `${st.ms}ms`, transitionTimingFunction: stepsFor(st.ms) }}
    >
      {st.mode === 'flee' && (
        <span className="sky__chase" style={st.face < 0 ? { left: '92%' } : { right: '92%' }}>
          {dogs.slice(0, 3).map((dog, i) => (
            <DogPicture key={i} look={dog} pose="run" facing={st.face} scale={DOG_SCALE} />
          ))}
        </span>
      )}
      {holding && player && (
        <span className="sky__wolfrun-prey" style={st.face < 0 ? { left: '62%' } : { right: '62%' }}>
          <Puff color={player.color} facing={-st.face} />
          <span className="sky__name">{player.seat === you ? 'You' : player.name}</span>
        </span>
      )}
      {sheet ? (
        <span className="sky__wolfrun-art" style={{ '--w': sheet.w, '--h': sheet.h, scale: st.face < 0 ? '-1 1' : undefined }}>
          <span className="sprite__sheet" style={sheetStyle(sheet, 640)} />
        </span>
      ) : (
        <Sticker name="wolf" />
      )}
    </div>
  )
}

// ---- moving about ----

function useMovers(targets) {
  const [movers, setMovers] = useState({})
  const want = useRef(targets)
  want.current = targets
  const doneAt = useRef({})
  useEffect(() => {
    const tick = () => {
      const t = performance.now()
      const W = window.innerWidth
      const H = window.innerHeight
      setMovers((was) => {
        const next = {}
        let changed = false
        for (const [key, to] of Object.entries(want.current)) {
          const at = was[key]
          const done = doneAt.current
          if (!at) {
            next[key] = { x: to.x, y: to.y, dx: to.dx, dy: to.dy, gx: 0, gy: 0, ms: 1, delay: 0, mood: 'idle', facing: Math.random() < 0.5 ? 1 : -1, popKey: to.popKey ?? 0 }
            done[key] = t + Math.random() * 3000
            changed = true
            continue
          }
          if ((to.popKey ?? 0) !== at.popKey) {
            next[key] = { ...at, x: to.x, y: to.y, dx: to.dx, dy: to.dy, gx: 0, gy: 0, ms: 1, delay: 0, mood: 'idle', pop: true, popKey: to.popKey ?? 0 }
            done[key] = t + 1500
            changed = true
            continue
          }
          if (to.x !== at.x || to.y !== at.y || to.dx !== at.dx || to.dy !== at.dy) {
            const mx = ((to.x - at.x) * W) / 100 + to.dx - at.dx - at.gx
            const my = ((to.y - at.y) * H) / 100 + to.dy - at.dy - at.gy
            const dist = Math.hypot(mx, my)
            const speed = to.catchUp && dist > to.catchUp.px ? to.catchUp.speed : to.speed
            const ms = Math.max(300, Math.round((dist / speed) * 1000))
            next[key] = { ...at, x: to.x, y: to.y, dx: to.dx, dy: to.dy, gx: 0, gy: 0, ms, delay: to.delay ?? 0, mood: 'walking', facing: mx < -2 ? -1 : mx > 2 ? 1 : at.facing, arrive: to.face, pop: false }
            // (a little longer: a walking flock moves its sheep on again before then)
            done[key] = t + (to.delay ?? 0) + ms + 450
            changed = true
            continue
          }
          if (t < (done[key] ?? 0)) {
            next[key] = at
            continue
          }
          changed = true
          const { mood, steps } = nextMood(at.mood ?? 'idle', Math.random)
          if (mood === 'walking') {
            const roam = to.roam ?? 10
            const gx = clamp(at.gx + (Math.random() - 0.5) * roam * 1.6, -roam, roam)
            const gy = clamp(at.gy + (Math.random() - 0.5) * roam * 0.8, -roam / 2, roam / 2)
            const ms = Math.max(400, Math.round((Math.hypot(gx - at.gx, gy - at.gy) / WALK_PX_S) * 1000))
            done[key] = t + ms
            next[key] = { ...at, gx, gy, ms, delay: 0, mood, facing: gx < at.gx ? -1 : gx > at.gx ? 1 : at.facing, arrive: undefined, pop: false }
          } else {
            done[key] = t + Math.round(steps * STEP_MS)
            // just got where it was going: face the way it was told to; otherwise now and then turn round
            const facing = at.arrive ?? (mood === 'idle' && Math.random() < 0.3 ? -at.facing : at.facing)
            next[key] = { ...at, mood, delay: 0, facing, arrive: undefined }
          }
        }
        if (Object.keys(was).length !== Object.keys(next).length) changed = true
        return changed ? next : was
      })
    }
    const first = setTimeout(tick, 0)
    const id = setInterval(tick, 250)
    return () => {
      clearTimeout(first)
      clearInterval(id)
    }
  }, [])
  return movers
}


// the meadow a wandering puff may go about in, as % of the screen
// (below the wall along the top of the green: partyField.js)
const ROAM = { x0: 5, x1: 95, y0: FIELD_AT * 100 + 7, y1: 93 }
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))

// ---- keeping out from under the cards ----
// The cards on top (the round, the reveal, the scores...) are measured where
// they really are, and every sheep keeps out from under them.
const CARD_PAD = 30 // px round a card that a sheep keeps clear of (about its own size)

/** The cards on screen, as boxes in % of the screen, padded by CARD_PAD. */
function measureCards() {
  const W = window.innerWidth
  const H = window.innerHeight
  // (a card that turns sits in a box as wide as the screen: measure the card)
  return [...document.querySelectorAll('.barn > *:not(.barn-notice, .flip), .barn .flip__card > *')]
    .map((el) => el.getBoundingClientRect())
    .filter((b) => b.width > 0 && b.height > 0 && b.bottom > 0 && b.top < H)
    .map((b) => ({
      x0: Math.round(((b.left - CARD_PAD) / W) * 100),
      x1: Math.round(((b.right + CARD_PAD) / W) * 100),
      y0: Math.round(((b.top - CARD_PAD) / H) * 100),
      y1: Math.round(((b.bottom + CARD_PAD) / H) * 100),
    }))
}
const sameCards = (a, b) => a.length === b.length && a.every((c, i) => c.x0 === b[i].x0 && c.x1 === b[i].x1 && c.y0 === b[i].y0 && c.y1 === b[i].y1)

/** The cards' boxes, kept up to date as they change (a new phase, a longer list...). */
function useCards() {
  const [cards, setCards] = useState([])
  useEffect(() => {
    const look = () => setCards((was) => {
      const now = measureCards()
      return sameCards(was, now) ? was : now
    })
    look()
    const id = setInterval(look, 300)
    window.addEventListener('resize', look)
    return () => {
      clearInterval(id)
      window.removeEventListener('resize', look)
    }
  }, [])
  return cards
}

/** Is a spot (in %) out from under every card? `below`: extra room (in %) needed under each card. */
const isClear = (p, cards, below = 0) => !cards.some((c) => p.x > c.x0 && p.x < c.x1 && p.y > c.y0 && p.y < c.y1 + below)

/** The nearest spot to `p` that's out from under the cards (and on the meadow). */
function clearSpot(p, cards, below = 0) {
  if (isClear(p, cards, below)) return p
  for (let r = 3; r <= 100; r += 3) {
    for (let k = 0; k < 16; k++) {
      // (down first: the cards are mostly at the top)
      const a = Math.PI / 2 + (k / 16) * 2 * Math.PI
      const q = { x: clamp(p.x + Math.cos(a) * r * 0.8, ROAM.x0, ROAM.x1), y: clamp(p.y + Math.sin(a) * r, ROAM.y0, ROAM.y1) }
      if (isClear(q, cards, below)) return { ...p, ...q }
    }
  }
  return p
}
const STEP_MS = 1000 / 60 // the main game counts in steps of 1/60 s
const WALK_PX_S = 16 // how fast a sheep ambles round its spot, in screen pixels a second
const STEP_EVERY_MS = 50 // a moving sheep moves on a step this often (still in steps, but small ones)
// a CSS timing function that moves in steps, about one every STEP_EVERY_MS
const stepsFor = (ms) => `steps(${Math.max(3, Math.round(ms / STEP_EVERY_MS))}, end)`
const MOVE_MS = 2400 // how long a move takes when nothing says otherwise

const background = (pic) => ({
  backgroundImage: `url(${pic.url})`,
  ...(pic.tile ? { backgroundSize: `${pic.w * ART_PX}px ${pic.h * ART_PX}px` } : { backgroundSize: 'cover', backgroundPosition: 'center' }),
})

function useSize() {
  const [size, setSize] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }))
  useEffect(() => {
    const on = () => setSize({ w: window.innerWidth, h: window.innerHeight })
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])
  return size
}

const MOOD_MS = 700 // day into night, and back

const sharePct = (share) => (share == null ? '' : `${share < 0.01 ? '<1' : Math.round(share * 100)}%`)

// a world sheep's place: its target, plus where it has grazed to round it
// (the nearer one stands in front: `h` is the screen's height)
const depth = (s, h) => Math.max(1, Math.round((s.y * h) / 100 + s.dy + (s.gy ?? 0)))
const npcStyle = (n, h) => ({
  zIndex: depth(n, h),
  left: `calc(${n.x}% + ${n.dx + n.gx}px)`,
  top: `calc(${n.y}% + ${n.dy + n.gy}px)`,
  transitionDelay: `${n.delay}ms`,
  transitionDuration: `${n.ms}ms`,
  transitionTimingFunction: stepsFor(n.ms),
})

const sheepClass = (p, s, barn) =>
  `sky__sheep sky__sheep--${s.mode}${p.seat === barn.you ? ' is-you' : ''}${p.answered ? ' is-in' : ''}${p.away ? ' is-away' : ''}${s.mood === 'walking' ? ' is-walking' : ''}${s.pop ? ' is-pop' : ''}${s.mode === 'taken' ? ' is-gone' : ''}`

// where a sheep stands, and how it gets there: in steps, like pixel art
function moveStyle(s) {
  const ms = s.ms || MOVE_MS
  return {
    left: `calc(${s.x}% + ${s.dx}px)`,
    top: `calc(${s.y}% + ${s.dy}px)`,
    transitionDelay: `${s.delay}ms`,
    transitionDuration: `${ms}ms`,
    transitionTimingFunction: stepsFor(ms),
  }
}

/** A pixel puff of smoke: a sheep coming back (or being eaten). Keyed, so each one plays once. */
const Poof = () => <span className="sky__poof" aria-hidden="true" />

export default function SkyView({ barn }) {
  const ref = useRef(null)
  const size = useSize()
  const art = useFriendsArt() // your meadow, if you've drawn one (art.js)

  // the green, painted for this screen's size, in the round's mood
  const mood = SCARED_PHASES.includes(barn.phase) ? 'wolf' : barn.round?.label === 'stray' && barn.phase !== 'lobby' && barn.phase !== 'end' ? 'night' : 'day'
  const moodRef = useRef(mood)
  useEffect(() => {
    moodRef.current = mood
  }, [mood])
  const fallRef = useRef(null) // the rain and the snow, over the sheep
  const ownMeadow = !!art.meadow
  useEffect(() => {
    if (ownMeadow) return
    const cnv = ref.current
    const g = cnv.getContext('2d')
    const air = fallRef.current.getContext('2d')
    const still = isStill()
    let scene = null
    let scenery = null
    let shown = moodRef.current // the mood it's in, and the one it's leaving
    let was = null
    let since = 0
    let later = []
    const paint = () => {
      if (!scene) return
      const now = performance.now()
      const time = still ? 0 : Math.floor((now * 60) / 1000)
      air.clearRect(0, 0, cnv.width, cnv.height)
      scene.fall(air, time)
      if (moodRef.current !== shown) {
        was = shown
        shown = moodRef.current
        since = now
      }
      const t = was && !still ? Math.min(1, Math.ceil(((now - since) / MOOD_MS) * 5) / 5) : 1
      if (t >= 1) was = null
      if (was) scene.paint(g, was, time)
      if (!was) return scene.paint(g, shown, time)
      // (one over the other, in a few steps)
      fade ??= document.createElement('canvas')
      if (fade.width !== cnv.width || fade.height !== cnv.height) Object.assign(fade, { width: cnv.width, height: cnv.height })
      scene.paint(fade.getContext('2d'), shown, time)
      g.globalAlpha = t
      g.drawImage(fade, 0, 0)
      g.globalAlpha = 1
    }
    let fade = null
    const make = () => {
      const W = Math.ceil(window.innerWidth / ART_PX)
      const H = Math.ceil(window.innerHeight / ART_PX)
      painted = landKey()
      scene = partyField(W, H, scenery, still)
      for (const c of [cnv, air.canvas]) Object.assign(c, { width: W, height: H })
      paint()
      // the other moods, one at a time, before they're wanted
      later.forEach(clearTimeout)
      const made = scene
      later = ['day', 'night', 'wolf'].map((m, i) => setTimeout(() => made.ready(m), 2600 + i * 160))
    }
    let painted = null // the season (and snow) it's painted in
    const unwatch = watchClimate(() => scene && landKey() !== painted && make())
    let gone = false
    loadScenery().then((own) => {
      if (gone) return
      scenery = own
      make()
    })
    const id = setInterval(paint, 80)
    let t
    const onResize = () => {
      clearTimeout(t)
      t = setTimeout(make, 150)
    }
    window.addEventListener('resize', onResize)
    return () => {
      gone = true
      unwatch()
      clearInterval(id)
      clearTimeout(t)
      later.forEach(clearTimeout)
      window.removeEventListener('resize', onResize)
    }
  }, [ownMeadow])

  // the flocks, and every sheep walking with its flock
  const cards = useCards()
  const n = npcCount(size, barn.players.length)
  const moversRef = useRef({})
  const { spots: places, world } = useFlocks(barn, n, size, cards, moversRef)

  // the wolf: who it ate and who it took (gone till next round, when they poof back)
  const [eaten, setEaten] = useState(() => new Set())
  const [gone, setGone] = useState(() => new Set())
  const [chasing, setChasing] = useState(new Set()) // players whose guard dogs are off after the wolf
  const back = useRef({ eaten: new Set(), gone: new Set() }) // (the same, for when they come back)
  const [pops, setPops] = useState({})
  const [runs, setRuns] = useState([])
  const sv = barn.survival
  const fateKey = barn.phase === 'fate' && sv?.result ? `${barn.game}-${barn.round?.number}` : null
  useEffect(() => {
    if (fateKey) {
      const pos = (key) => {
        const m = moversRef.current[key]
        return m ? { x: (m.x * window.innerWidth) / 100 + m.dx + m.gx, y: (m.y * window.innerHeight) / 100 + m.dy + m.gy } : null
      }
      const taken = new Set()
      const caught = sv.result.filter((r) => !r.safe).map((r) => r.seat)
      const saved = new Set(sv.result.filter((r) => r.savedBy?.length).map((r) => r.seat))
      setRuns(caught.map((seat, k) => planRun(seat, k, pos, n, { w: window.innerWidth, h: window.innerHeight }, taken)).filter(Boolean).map((run) => ({ ...run, saved: saved.has(run.seat) })))
      return
    }
    // it's over: the ones it ate and took come back, in a poof
    setRuns([])
    setChasing(new Set())
    const { eaten: ate, gone: took } = back.current
    if (!ate.size && !took.size) return
    back.current = { eaten: new Set(), gone: new Set() }
    setPops((p) => {
      const next = { ...p }
      for (const i of ate) next[`npc-${i}`] = (next[`npc-${i}`] ?? 0) + 1
      for (const s of took) next[`p-${s}`] = (next[`p-${s}`] ?? 0) + 1
      return next
    })
    setEaten(new Set())
    setGone(new Set())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fateKey])

  const targets = useMemo(() => {
    const T = {}
    const gap = gapOf(size)
    for (const [key, p] of Object.entries(places)) {
      T[key] = {
        x: (p.x / size.w) * 100,
        y: (p.y / size.h) * 100,
        dx: 0,
        dy: 0,
        speed: p.speed,
        // (one that's joining another flock, far off, hurries; one asleep doesn't)
        catchUp: p.lag ? undefined : { px: gap * 2.5, speed: RUN_PX_S },
        popKey: pops[key] ?? 0,
      }
    }
    return T
  }, [places, size, pops])
  const movers = useMovers(targets)
  moversRef.current = movers
  const { spots, marks, lights, glows } = useMemo(() => layout(barn, movers, world, gone), [barn, movers, world, gone])
  // the world's best answer rides on the main flock: its favourite on a Herd
  // round, its most unique on a Stray one
  const best = (barn.phase === 'reveal' || barn.phase === 'board') && barn.result?.world
  const bestAnswer = best && (barn.round?.label === 'stray' ? best.rarest : best.top)
  const flockTop = bestAnswer?.name ? mainFlock(world, movers, size) : null
  const main = flockTop && (() => {
    const w = labelWidth(Math.max(bestAnswer.name.length + 5, 14), size)
    const x = flockTop.x + onScreen(flockTop.x, w, size)
    const bottom = Math.max(flockTop.y - 26, narrowOf(size) ? 44 : 50)
    return { x, y: bottom, box: { x, w, top: bottom - (narrowOf(size) ? 48 : 54), bottom: bottom + 8 } }
  })()
  const { lift, shift } = useMemo(() => unstack(marks, spots, size, main ? [main.box] : []), [marks, spots, size, main?.x, main?.y])

  const label = barn.round?.label
  const wolfVisit = SCARED_PHASES.includes(barn.phase)
  const night = mood !== 'day'
  // the crown flies to whoever's in the lead, wherever they are
  const leaders = barn.phase === 'board' || barn.phase === 'end' ? leadersOf(barn.players) : new Set()

  // likes float up from the answer they were for
  const [floats, setFloats] = useState([])
  const before = useRef({})
  const reactions = barn.result?.reactions
  useEffect(() => {
    const now = reactions ?? {}
    const add = []
    for (const [key, r] of Object.entries(now)) {
      const was = before.current[key]?.sheep ?? 0
      const seat = Object.keys(marks).find((s) => marks[s].group != null && String(marks[s].group) === String(key))
      const at = seat && spots[seat]
      for (let i = was; i < r.sheep; i++) {
        add.push({ id: `${key}-like-${Date.now()}-${i}`, sticker: 'sheep', x: at?.x ?? 50, y: at?.y ?? 30, dx: (at?.dx ?? 0) + (Math.random() - 0.5) * 60, dy: at?.dy ?? 0 })
      }
    }
    before.current = now
    if (!add.length) return
    // (the timer that takes them away again is left to run: it only removes its own)
    const show = requestAnimationFrame(() => {
      setFloats((f) => [...f, ...add])
      setTimeout(() => setFloats((f) => f.filter((x) => !add.includes(x))), 1800)
    })
    return () => cancelAnimationFrame(show)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reactions])

  const npcs = Array.from({ length: n }, (_, i) => movers[`npc-${i}`])
  const playerOf = Object.fromEntries(barn.players.map((p) => [p.seat, p]))
  const guards = barn.survival?.guards ?? {}
  const guardsOf = (seat) => (wolfVisit ? Object.keys(guards).filter((g) => guards[g] === seat && playerOf[g]) : [])
  return (
    <div className={`sky${night ? ' sky--night' : ''}${barn.phase === 'reveal' ? ' sky--reveal' : ''}${wolfVisit ? ' sky--wolf' : ''}`} aria-hidden="true">
      {art.meadow ? (
        <>
          <div className="sky__field sky__art" style={background(art.meadow)} />
          {art.night && <div className="sky__field sky__art sky__art--night" style={background(art.night)} />}
        </>
      ) : (
        <>
          <canvas ref={ref} className="sky__field" />
          <canvas ref={fallRef} className="sky__field sky__fall" />
        </>
      )}
      {art.meadow && !art.night && <div className="sky__night" />}
      {/* it flips between day and night with a flash */}
      <div key={`${barn.round?.number}-${label}`} className="sky__flash" />
      {glows.map((seat) => (
        <div key={`spot-${seat}`} className="sky__spotlight" style={moveStyle(spots[seat])} />
      ))}
      {/* the world's sheep, under the players' */}
      {npcs.map((m, i) =>
        m ? (
          <div key={`npc-${i}`} className={`sky__sheep sky__npc${m.mood === 'walking' ? ' is-walking' : ''}${m.pop ? ' is-pop' : ''}${eaten.has(i) ? ' is-eaten' : ''}`} style={npcStyle(m, size.h)}>
            <Puff color={NPC_COLORS[i % NPC_COLORS.length]} action={m.mood} facing={m.facing} />
            {(m.pop || eaten.has(i)) && <Poof key={`${m.popKey}-${eaten.has(i)}`} />}
          </div>
        ) : null,
      )}
      {lights.map((l) => (
        <div key={`danger-${l.key}`} className="sky__spotlight sky__spotlight--danger" style={{ left: `${l.x}%`, top: `${l.y}%` }} />
      ))}
      {barn.players.map((p) => {
        const s = spots[p.seat]
        return (
          <div key={p.seat} className={sheepClass(p, s, barn)} style={{ ...moveStyle(s), zIndex: depth(s, size.h) }}>
            <Puff color={p.color} action={s.mood ?? 'idle'} facing={s.facing} />
            <span className="sky__name">{p.seat === barn.you ? 'You' : p.name}</span>
            {!chasing.has(p.seat) && guardsOf(p.seat).length > 0 && (
              <span className="sky__guards">
                {guardsOf(p.seat).slice(0, 3).map((g) => (
                  <DogPicture key={g} look={playerOf[g]?.dog} pose="sit" facing={-1} scale={DOG_SCALE} />
                ))}
              </span>
            )}
            {s.pop && <Poof key={s.popKey} />}
          </div>
        )
      })}
      {/* the world's best answer: under the players' answers */}
      {main && (
        <p className={`sky__best sky__best--${barn.round?.label === 'stray' ? 'stray' : 'herd'}`} style={{ left: `${main.x}px`, top: `${main.y}px` }}>
          <span className="sky__best-what">{barn.round?.label === 'stray' ? 'World’s rarest' : 'World’s #1'}</span>
          {bestAnswer.name} <small>{sharePct(bestAnswer.share)}</small>
        </p>
      )}
      {/* the stickers and the answers, on a layer above every sheep: each rides
          on an invisible copy of its sheep, so it moves just as the sheep does */}
      {barn.players.map((p, i) => {
        const s = spots[p.seat]
        const tag =
          s.mode === 'wolf' ? <Sticker name="wolf" />
          : leaders.has(p.seat) ? <span className="sky__crown"><Sticker name="crown" /></span>
          : s.mode === 'asleep' ? <span className="sky__zzz">z</span>
          : null
        const m = marks[p.seat]
        return (
          <div key={`tag-${p.seat}`} className={`${sheepClass(p, s, barn)} sky__ghost`} style={moveStyle(s)}>
            {tag}
            {m && (
              <p
                key={m.typing ? 'typing' : m.locked ? 'said' : 'mark'}
                className={`sky__mark${m.verdict ? (m.verdict.good ? ' sky__mark--good' : ' sky__mark--bad') : ''}${m.typing ? ' sky__mark--typing' : ''}`}
                style={{ animationDelay: m.typing || m.locked ? '0ms' : `${250 + i * 120}ms`, '--lift': `${lift[p.seat] ?? 0}px`, '--shift': `${shift[p.seat] ?? 0}px` }}
              >
                <span className="sky__mark-name">
                  {m.name}
                  {m.share != null && <small> {sharePct(m.share)}</small>}
                  {m.typing && <span className="sky__caret" />}
                </span>
                {m.verdict && (
                  <span className="sky__verdict">
                    {m.verdict.good ? '✓' : '✗'} {m.verdict.text}
                  </span>
                )}
              </p>
            )}
            <Puff color={p.color} facing={s.facing} />
            <span className="sky__name">{p.seat === barn.you ? 'You' : p.name}</span>
          </div>
        )
      })}
      {runs.map((r) => (
        <WolfRun
          key={`wolf-${fateKey}-${r.seat}`}
          run={r}
          player={playerOf[r.seat]}
          you={barn.you}
          dogs={guardsOf(r.seat).map((g) => playerOf[g]?.dog)}
          onChase={(seat) => setChasing((c) => new Set(c).add(seat))}
          onEat={(i) => {
            back.current.eaten.add(i)
            setEaten((e) => new Set(e).add(i))
          }}
          onGrab={(seat) => {
            back.current.gone.add(seat)
            setGone((g) => new Set(g).add(seat))
          }}
        />
      ))}
      {floats.map((f) => (
        <span key={f.id} className="sky__float" style={{ left: `calc(${f.x}% + ${f.dx}px)`, top: `calc(${f.y}% + ${f.dy}px)` }}>
          <Sticker name={f.sticker} />
        </span>
      ))}
    </div>
  )
}
