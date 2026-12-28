// How one sheep on the party's meadow gets about (SkyView.jsx). Its flock
// (flocks.js) only says roughly where it should be; the sheep decides the rest,
// in its own time:
//
//   grazing    head down most of the while, now and then a step or two to the
//              next bit of grass, or a look round
//   following  it lets the flock get a little way off before it minds. Then its
//              head comes up and it ambles after it, the ones at the front first
//              and the rest one after another
//   hurrying   a flock that's splitting off, or a long way to go: it trots
//   scared     straight into the huddle, head up, and no grazing
//
// Places are in screen pixels, times in ms.

const FAR = 90 // px: further off than this, it trots
const TROT_PX_S = 58
export const LOOK_MS = 250 // it makes up its mind this often...
const SOON = 60 // ...give or take this much
const LEG = 120 // px: the most it walks before it looks where it's going again

/** A new sheep, standing at `p`. Each has its own pace, and its own idea of near enough. */
export const newMind = (p, t, rand = Math.random) => ({
  pace: 17 + rand() * 10,
  ease: 14 + rand() * 20,
  from: p,
  to: p,
  start: t,
  until: t + rand() * 2500,
  notice: 0, // when it'll set off after its flock (0: it hasn't got to)
  step: false, // only a step or two, grazing
})

const lerp = (a, b, f) => a + (b - a) * f
const far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)

/** Where it is right now, on its way or not. */
export function whereIs(mind, t) {
  const f = t >= mind.until ? 1 : Math.max(0, (t - mind.start) / (mind.until - mind.start || 1))
  return { x: lerp(mind.from.x, mind.to.x, f), y: lerp(mind.from.y, mind.to.y, f) }
}

/**
 * What it does next, or null to carry on: { mood, facing, and, if it's off
 * somewhere, to (px) and ms }.
 *   now    { mood, facing }: what it's doing
 *   spot   { x, y, speed (its flock's), wait (0 at the front of the flock, 1 at the
 *          back), lag: it slept through the round, alert: the wolf's about }
 *   others where the rest are standing (to keep off their patch)
 */
export function nextMove(mind, now, spot, t, others = [], rand = Math.random) {
  const here = whereIs(mind, t)
  const behind = far(here, spot)
  const walking = now.mood === 'walking' && t < mind.until - SOON
  const hurry = spot.speed > 40
  const near = spot.alert ? 6 : hurry ? 14 : mind.ease

  const walk = (to, pace, step = false) => {
    // (whole looks long, so it stops walking just as it gets there)
    const ms = Math.max(1, Math.ceil(far(here, to) / pace / (LOOK_MS / 1000))) * LOOK_MS
    const dx = to.x - here.x
    Object.assign(mind, { from: here, to, start: t, until: t + ms, notice: 0, step })
    return { mood: 'walking', facing: Math.abs(dx) < 3 ? now.facing : dx < 0 ? -1 : 1, to, ms }
  }
  const stay = (mood, least, most, facing = now.facing) => {
    Object.assign(mind, { from: here, to: here, start: t, until: t + least + rand() * (most - least) })
    return { mood, facing }
  }

  // its flock's moved on
  if (behind > near) {
    if (walking && !mind.step) {
      // (on its way: only a new heading if where it's going has moved a good bit)
      if (mind.until - t > LOOK_MS && (far(mind.to, spot) < Math.max(24, mind.ease * 1.5) || (!hurry && mind.aimed && far(mind.aimed, spot) < 40))) return null
    } else if (now.mood === 'walking' && !mind.step) {
      // (a stretch done, and more to go: it keeps walking)
    } else if (!mind.notice) {
      mind.notice = t + (spot.alert ? rand() * 350 : (spot.wait * 1500 + rand() * 900) * (hurry ? 0.45 : 1)) * (spot.lag ? 2 : 1)
      return now.mood === 'idle' || walking ? null : { mood: 'idle', facing: now.facing } // (its head comes up)
    } else if (t < mind.notice) return now.mood === 'walking' && !walking ? { mood: 'idle', facing: now.facing } : null
    const pace = spot.lag ? 11 : hurry || spot.alert ? Math.max(TROT_PX_S, spot.speed * (1.15 + rand() * 0.25)) : behind > FAR ? TROT_PX_S : mind.pace * (behind > 50 ? 1.35 : 1)
    // not to the very spot: somewhere about it, a stretch at a time, and never dead straight
    const loose = spot.alert ? 0 : mind.ease * 0.45
    const aim = { x: spot.x + (rand() - 0.5) * 2 * loose, y: spot.y + (rand() - 0.5) * loose }
    const way = far(here, aim)
    if (way > LEG && !hurry) {
      const f = LEG / way
      const veer = (rand() - 0.5) * 0.3
      const [dx, dy] = [(aim.x - here.x) * f, (aim.y - here.y) * f]
      Object.assign(aim, { x: here.x + dx - dy * veer, y: here.y + dy + dx * veer })
    }
    mind.aimed = { x: spot.x, y: spot.y }
    return walk(aim, pace)
  }

  mind.notice = 0
  if (t < mind.until - SOON) return null
  if (spot.alert || spot.lag) return stay('idle', 700, 2000, spot.lag || rand() < 0.7 ? now.facing : -now.facing)

  // near enough: the grass
  const nibble = () => {
    // the next bit of grass, mostly ahead of it, not too far from its place and off everyone else's
    let best = null
    for (let k = 0; k < 4; k++) {
      const turn = (rand() - 0.5) * 2 * (k < 3 ? 0.9 : Math.PI)
      const len = 7 + rand() * 11
      const p = { x: here.x + Math.cos(turn) * len * now.facing, y: here.y + Math.sin(turn) * len * 0.6 }
      if (far(p, spot) > mind.ease) continue
      const room = Math.min(60, ...others.map((o) => far(o, p)))
      if (!best || room > best.room) best = { p, room }
    }
    return best ? walk(best.p, 11, true) : stay('idle', 500, 1400, -now.facing)
  }
  const luck = rand()
  if (now.mood === 'walking') return mind.step ? stay('eating', 2200, 6000) : luck < 0.5 ? stay('idle', 400, 1600) : stay('sniff', 500, 1100)
  if (now.mood === 'sniff') return stay('eating', 3000, 8000)
  if (now.mood === 'eating') return luck < 0.5 ? nibble() : luck < 0.75 ? stay('idle', 900, 3200) : stay('eating', 2000, 5000)
  return luck < 0.7 ? stay('sniff', 500, 1200) : luck < 0.9 ? nibble() : stay('idle', 800, 2400, -now.facing)
}
