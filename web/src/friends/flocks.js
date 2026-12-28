// The flocks on Friends mode's meadow (SkyView.jsx), as a little state machine.
//
// Every sheep is in a flock: the players' sheep and the world's sheep (the
// NPCs, the popularity vote). A flock walks together: its middle heads one
// way, turning a little now and then, resting now and then (they graze),
// keeping on the meadow, out from under the cards and away from other flocks.
//
//   start      everyone in one flock, walking together
//   reveal     (regroup) for each answer:
//                away from the crowd (a third or less as popular worldwide as
//                the world's favourite answer: 10% when the top one has 30%):
//                its players head off a new way, fast, and
//                some of the world's sheep go with them, as many as the score
//                they got (so the flocks split up)
//                with the crowd (over that third): its players join the main
//                herd (the flock with the most of the world's sheep), and
//                more of the world's sheep gather to it the closer the answer
//                is to the world's favourite, breaking off other flocks.
//                The world's favourite itself (a perfect match): the whole
//                herd comes together with them (all but the ones that went
//                off with a stray this round).
//                no answer (asleep): stays in its flock, lagging behind
//   survival   the flocks stop and huddle (scared)
//   new game   everyone comes back together into one flock
//
// This is only where each flock is going and who's in it. How each sheep gets to
// its place in it, in its own time, is graze.js.
//
// Positions here are in screen pixels.

export const WALK_PX_S = 14 // a flock ambling along
export const BOOST_PX_S = 72 // a flock that just split off, hurrying away
const BOOST_MS = 4600
const TICK_TURN = 0.3 // how much a flock's heading wanders each tick (radians, at most)

const rand = (a, b) => a + Math.random() * (b - a)
const hyp = (x, y) => Math.hypot(x, y)

let ids = 0
const newFlock = (x, y, a, t) => ({ id: `f${++ids}`, x, y, a, seats: [], npcs: [], walkUntil: t + rand(4000, 8000), restUntil: 0, resting: false, boostUntil: 0 })

/** The px between sheep in a flock, and how far a flock of `count` reaches from its middle. */
export const gapOf = (size) => (size.w < 640 ? 29 : 43)
export const radiusOf = (count, size) => gapOf(size) * 0.7 * Math.sqrt(count + 0.5)

/** A tight bunch round a middle, as in a flock: a sunflower spiral, flattened. */
export const bunch = (k, gap) => [Math.cos(k * 2.4) * gap * 0.7 * Math.sqrt(k + 0.5), Math.sin(k * 2.4) * gap * 0.45 * Math.sqrt(k + 0.5)]

/**
 * The meadow's world: { flocks: { id: flock }, seatFlock: { seat: id },
 * npcFlock: [id per NPC], lag: Set of seats that slept through the last round }.
 */
export const emptyWorld = () => ({ flocks: {}, seatFlock: {}, npcFlock: [], lag: new Set() })

const members = (f) => f.seats.length + f.npcs.length
const flockList = (w) => Object.values(w.flocks)
const biggest = (list) => list.reduce((a, b) => (!a || members(b) > members(a) ? b : a), null)

function moveSeat(w, seat, to) {
  const from = w.flocks[w.seatFlock[seat]]
  if (from) from.seats = from.seats.filter((s) => s !== seat)
  to.seats.push(seat)
  w.seatFlock[seat] = to.id
}

function moveNpc(w, i, to) {
  const from = w.flocks[w.npcFlock[i]]
  if (from) from.npcs = from.npcs.filter((k) => k !== i)
  to.npcs.push(i)
  w.npcFlock[i] = to.id
}

/** Drops empty flocks; a flock of a few world sheep and no players joins the nearest flock. */
function tidy(w) {
  for (const f of flockList(w)) if (!members(f)) delete w.flocks[f.id]
  for (const f of flockList(w)) {
    if (f.seats.length || f.npcs.length >= 3) continue
    const others = flockList(w).filter((g) => g !== f)
    if (!others.length) continue
    const near = others.reduce((a, b) => (hyp(b.x - f.x, b.y - f.y) < hyp(a.x - f.x, a.y - f.y) ? b : a))
    for (const i of [...f.npcs]) moveNpc(w, i, near)
    delete w.flocks[f.id]
  }
}

/**
 * Keeps the world in step with who's here: new players join the biggest flock
 * that has players in it, the ones who left are dropped, and the world's
 * sheep are added to (the biggest flock) or taken away to make `n`.
 */
export function sync(w, seats, n, home, t) {
  if (!flockList(w).length) {
    const f = newFlock(home.x, home.y, rand(0, 2 * Math.PI), t)
    w.flocks[f.id] = f
  }
  for (const seat of Object.keys(w.seatFlock)) {
    if (seats.includes(seat)) continue
    const f = w.flocks[w.seatFlock[seat]]
    if (f) f.seats = f.seats.filter((s) => s !== seat)
    delete w.seatFlock[seat]
  }
  for (const seat of seats) {
    if (w.flocks[w.seatFlock[seat]]) continue
    const withPlayers = flockList(w).filter((f) => f.seats.length)
    moveSeat(w, seat, biggest(withPlayers.length ? withPlayers : flockList(w)))
  }
  while (w.npcFlock.length > n) {
    const i = w.npcFlock.length - 1
    const f = w.flocks[w.npcFlock[i]]
    if (f) f.npcs = f.npcs.filter((k) => k !== i)
    w.npcFlock.pop()
  }
  for (let i = 0; i < n; i++) if (!w.flocks[w.npcFlock[i]]) moveNpc(w, i, biggest(flockList(w)))
  tidy(w)
}

/** A new game: everyone back together, in the biggest flock. */
export function reunite(w) {
  const into = biggest(flockList(w))
  if (!into) return
  for (const f of flockList(w)) {
    if (f === into) continue
    for (const s of [...f.seats]) moveSeat(w, s, into)
    for (const i of [...f.npcs]) moveNpc(w, i, into)
  }
  w.lag = new Set()
  tidy(w)
}

/**
 * Moves the flocks on by `dt` seconds. `fits(x, y, r)`: whether a flock
 * reaching `r` px round (x, y) is on the meadow and out from under the cards;
 * `open(x, y, r)`: the nearest place it fits.
 */
export function step(w, dt, t, size, fits, open) {
  const list = flockList(w)
  for (const f of list) {
    const R = radiusOf(members(f), size)
    // walking, then resting a while (grazing), then walking again; not while hurrying off
    const boosting = t < f.boostUntil
    if (!boosting) {
      if (f.resting && t >= f.restUntil) {
        f.resting = false
        f.walkUntil = t + rand(5000, 9000)
      } else if (!f.resting && t >= f.walkUntil) {
        f.resting = true
        f.restUntil = t + rand(6000, 13000) // (sheep graze more than they walk)
      }
    }
    // under a card or off the meadow (the cards moved): straight out of the way
    if (!fits(f.x, f.y, R)) {
      const to = open(f.x, f.y, R)
      const d = hyp(to.x - f.x, to.y - f.y)
      if (d > 1) {
        const go = Math.min(d, BOOST_PX_S * dt)
        f.a = Math.atan2(to.y - f.y, to.x - f.x)
        f.x += ((to.x - f.x) / d) * go
        f.y += ((to.y - f.y) / d) * go
      }
      f.speed = BOOST_PX_S
      continue
    }
    if (f.resting) {
      f.speed = 0
      continue
    }
    if (!boosting) f.a += rand(-TICK_TURN, TICK_TURN)
    // keep apart from the other flocks
    for (const g of list) {
      if (g === f) continue
      const dx = f.x - g.x
      const dy = f.y - g.y
      const d = hyp(dx, dy) || 1
      const apart = (R + radiusOf(members(g), size)) * 1.5 + 48
      if (d < apart) {
        const away = Math.atan2(dy, dx)
        // turn toward "away", harder the closer it is
        let diff = away - f.a
        while (diff > Math.PI) diff -= 2 * Math.PI
        while (diff < -Math.PI) diff += 2 * Math.PI
        f.a += diff * (boosting ? 0.15 : 0.5) * (1 - d / apart + 0.3)
      }
    }
    const spd = boosting ? BOOST_PX_S : WALK_PX_S
    let nx = f.x + Math.cos(f.a) * spd * dt
    let ny = f.y + Math.sin(f.a) * spd * dt
    if (!fits(nx, ny, R)) {
      // the edge of the meadow (or a card) ahead: turn back toward the open middle
      const mid = open(size.w / 2, size.h * 0.6, R)
      f.a = Math.atan2(mid.y - f.y, mid.x - f.x) + rand(-0.6, 0.6)
      nx = f.x + Math.cos(f.a) * spd * dt
      ny = f.y + Math.sin(f.a) * spd * dt
      if (!fits(nx, ny, R)) {
        f.speed = 0
        continue
      }
    }
    f.x = nx
    f.y = ny
    f.speed = spd
  }
}

/**
 * The answers are in: the flocks split up and come together (see the top).
 * `result`: the round's { groups, points, asleep }; `at(key)`: where a sheep
 * is now, in px ('p-<seat>' or 'npc-<i>').
 */
export function regroup(w, result, n, t, size, at) {
  const groupOf = {}
  for (const g of result.groups) for (const s of g.seats) groupOf[s] = g
  w.lag = new Set(result.asleep ?? [])
  const pts = (seats) => seats.reduce((a, s) => a + (result.points?.[s]?.base ?? 0), 0) / Math.max(1, seats.length) / 120
  const cap = Math.max(2, Math.round(n * 0.35)) // the most that go off with a stray
  const here = (seats) => {
    const ps = seats.map((s) => at(`p-${s}`)).filter(Boolean)
    return ps.length ? { x: ps.reduce((a, p) => a + p.x, 0) / ps.length, y: ps.reduce((a, p) => a + p.y, 0) / ps.length } : null
  }
  const nearest = (from, candidates, k) =>
    candidates
      .map((i) => ({ i, p: at(`npc-${i}`) }))
      .filter((c) => c.p)
      .sort((a, b) => hyp(a.p.x - from.x, a.p.y - from.y) - hyp(b.p.x - from.x, b.p.y - from.y))
      .slice(0, k)
      .map((c) => c.i)

  const groups = result.groups.filter((g) => g.seats.some((s) => w.seatFlock[s]))
  // a third as popular as the world's favourite, or less, splits off. With
  // nothing from the world to go by, an answer nobody else in the room gave does.
  const top = result.world?.top?.share ?? Math.max(0, ...result.groups.map((g) => g.share ?? 0))
  const away = (g) => (top > 0 ? (g.share ?? 0) <= top / 3 : g.seats.length < 2)

  const fresh = new Set() // the flocks that split off this round (their sheep stay with them)

  // away from the crowd: off a new way, with as many sheep as the score
  for (const g of groups.filter(away)) {
    const seats = g.seats.filter((s) => w.seatFlock[s])
    const p = here(seats)
    if (!p) continue
    const from = w.flocks[w.seatFlock[seats[0]]]
    const out = from ? Math.atan2(p.y - from.y, p.x - from.x) : rand(0, 2 * Math.PI)
    const lone = from && from.seats.length === seats.length && from.npcs.length === 0
    const a = (from && hyp(p.x - from.x, p.y - from.y) > 4 && !lone ? out : rand(0, 2 * Math.PI)) + rand(-0.5, 0.5)
    // a jump-start, so the split shows straight away
    const f = newFlock(p.x + Math.cos(a) * gapOf(size) * 1.5, p.y + Math.sin(a) * gapOf(size), a, t)
    f.boostUntil = t + BOOST_MS
    f.walkUntil = t + BOOST_MS + rand(5000, 9000)
    w.flocks[f.id] = f
    fresh.add(f.id)
    // the world's sheep that go along: the nearest in the flock(s) they're leaving
    const want = Math.round(cap * pts(seats))
    const pool = [...new Set(seats.map((s) => w.seatFlock[s]))].flatMap((id) => w.flocks[id]?.npcs ?? [])
    for (const i of nearest(p, pool, want)) moveNpc(w, i, f)
    for (const s of seats) moveSeat(w, s, f)
    // and the flock they left carries on the other way
    if (from && members(from)) {
      from.a = a + Math.PI + rand(-0.4, 0.4)
      from.boostUntil = t + BOOST_MS * 0.6
      from.resting = false
    }
  }

  // with the crowd: they join the main herd, and more of the world's sheep
  // gather to it the closer they were to the world's favourite
  const main = Object.values(w.flocks)
    .filter((f) => !fresh.has(f.id))
    .reduce((a, b) => (!a || b.npcs.length > a.npcs.length ? b : a), null)
  for (const g of groups.filter((g) => !away(g))) {
    const seats = g.seats.filter((s) => w.seatFlock[s])
    if (!seats.length) continue
    const theirs = [...new Set(seats.map((s) => w.flocks[w.seatFlock[s]]))].filter(Boolean)
    const into = main ?? theirs.reduce((a, b) => (b.npcs.length > a.npcs.length ? b : a))
    for (const s of seats) if (w.seatFlock[s] !== into.id) moveSeat(w, s, into)
    const share = g.share ?? 0
    // the world's favourite (a perfect match): the whole herd's with them
    const perfect = top > 0 && share >= top - 1e-9
    const closeness = top > 0 ? Math.min(1, share / top) : 0.5 // from 1/3 up to 1
    const want = perfect ? n : Math.min(Math.round(n * 0.9), Math.max(1, Math.round(n * (0.35 + 0.55 * closeness) * (0.75 + pts(seats) / 4))))
    if (into.npcs.length >= want) continue
    // more come, breaking off other flocks: first the ones with no players,
    // then the nearest (never the ones that just went off with a stray)
    const others = Object.values(w.flocks).filter((f) => f !== into && !fresh.has(f.id))
    const pool = [...others.filter((f) => !f.seats.length), ...others.filter((f) => f.seats.length)].flatMap((f) => f.npcs)
    for (const i of nearest({ x: into.x, y: into.y }, pool, want - into.npcs.length)) moveNpc(w, i, into)
  }
  tidy(w)
}

/**
 * Where every sheep should be, roughly: { 'p-<seat>' | 'npc-<i>': { x, y (px),
 * speed, wait, lag, alert } } (what graze.js calls its `spot`). The players are
 * toward the front of their flock, the world's sheep in a bunch around and
 * behind them; one that slept lags behind. They spread out to graze, and
 * scared, they huddle.
 */
export function places(w, size, scared) {
  const out = {}
  for (const f of Object.values(w.flocks)) {
    const tight = scared ? 0.72 : f.resting ? 1.15 : 1
    const gap = gapOf(size) * tight
    const R = radiusOf(members(f), size) * tight
    const hx = Math.cos(f.a)
    const hy = Math.sin(f.a)
    const speed = scared ? 0 : f.speed || 0
    // (0 at the front of the flock, 1 at the back: they set off in that order)
    const put = (key, dx, dy, more) => {
      const wait = Math.max(0, Math.min(1, 0.5 - (dx * hx + dy * hy) / (2 * R)))
      out[key] = { x: f.x + dx, y: f.y + dy, speed, wait, alert: scared, ...more }
    }
    const awake = f.seats.filter((s) => !w.lag.has(s))
    const asleep = f.seats.filter((s) => w.lag.has(s))
    awake.forEach((s, j) => {
      const side = (j - (awake.length - 1) / 2) * gap * 1.6
      // (not in a line: every other one hangs back)
      const ahead = (f.npcs.length ? R * 0.55 + gap * 0.4 : 0) - (j % 2) * gap * 1.1
      put(`p-${s}`, hx * ahead - hy * side, hy * ahead * 0.7 + hx * side * 0.7)
    })
    asleep.forEach((s, j) => {
      const side = (j - (asleep.length - 1) / 2) * gap
      const behind = R + gap * 1.6
      put(`p-${s}`, -hx * behind - hy * side, -hy * behind * 0.7 + hx * side * 0.7, { lag: true, speed: 0 })
    })
    f.npcs.forEach((i, k) => {
      const [bx, by] = bunch(k, gap)
      put(`npc-${i}`, bx - hx * gap * 0.4, by - hy * gap * 0.3)
    })
  }
  return out
}
