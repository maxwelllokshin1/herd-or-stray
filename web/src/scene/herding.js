// Herding your flock home: how Shep, the sheep and the wolf move. Only the
// rules, with no drawing (HerdField.jsx does that), in art pixels and steps of
// 1/60 second. A position is where the feet are.
//
//   Shep     runs to your crook, unless he's been told to stay. A whistle makes
//            him bark, which carries further
//   a sheep  grazes until he's near, then runs from him, sticking with the
//            others. (While he's staying put it shies from your crook a little.)
//            In front of the fold's gap it heads in, and then it stays in
//   a wolf   (from the second round) creeps up on the sheep and scatters them,
//            unless Shep sees him off first
//   rocks    everyone goes round them
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n))

const DOG_SPEED = 2.3
const SHEEP_SPEED = 1.2
const GRAZE_SPEED = 0.2
const BARK_STEPS = 28
const DOG_EDGE = 6 // he can get between a sheep and the edge...
const SHEEP_EDGE = 22 // ...because the sheep keep this far off it
const TOGETHER_STEPS = 150 // in this soon after the last one: they came together

/** Where the fold is, in a field from `top` down: a ring of stone at the back, its gap at the front. */
export function foldFor({ W, H, top }) {
  const rx = Math.round(clamp(W * 0.17, 42, 76))
  const ry = Math.round(Math.min(rx * 0.56, (H - top) * 0.26))
  return { x: Math.round(W * (W < 200 ? 0.58 : 0.7)), y: top + 13 + ry, rx, ry, gap: Math.round(clamp(rx * 0.42, 19, 27)) }
}

/** Boulders in the field, different each round: [{ x, y, r }], clear of the fold and the way in. */
export function rocksFor({ W, H, top, fold, round, rand }) {
  const rocks = []
  const want = W < 200 ? Math.min(1, round - 1) : Math.min(5, 1 + round)
  for (let tries = 0; tries < 80 && rocks.length < want; tries++) {
    const r = Math.round(9 + rand() * 5)
    const edge = Math.min(58, W * 0.28) // (nobody gets wedged between one and the edge of the field)
    const x = Math.round(edge + rand() * (W - edge * 2))
    const y = Math.round(top + 56 + rand() * (H - top - 96))
    if (x > fold.x - fold.rx - 26 && y < fold.y + fold.ry + 50) continue
    if (rocks.some((o) => Math.hypot(o.x - x, o.y - y) < 74)) continue
    rocks.push({ x, y, r })
  }
  return rocks
}

/** `flock`: [{ breed, color, gold }]. `round`: 1, 2, 3... */
export function createHerding({ W, H, top, flock, round = 1, rand }) {
  const fold = foldFor({ W, H, top })
  const rocks = rocksFor({ W, H, top, fold, round, rand })
  const mouth = fold.y + fold.ry // the gap's own line
  const fear = clamp(W * 0.17, 40, 62) // how near he can get before they run
  const lure = clamp(W * 0.16, 34, 66) // how near the gap they notice it
  const between = (a, b) => a + rand() * (b - a)
  const inside = (a, pad = 0) => ((a.x - fold.x) / (fold.rx + pad)) ** 2 + ((a.y - fold.y) / (fold.ry + pad)) ** 2 < 1
  const slot = () => {
    const way = rand() * Math.PI * 2
    const far = Math.sqrt(rand()) * 0.62
    return { x: fold.x + Math.cos(way) * fold.rx * far, y: fold.y + 4 + Math.sin(way) * fold.ry * far }
  }

  const dog = { x: fold.x - fold.rx * 0.5, y: mouth + 24, vx: 0, vy: 0, dir: -1, still: 999, bark: 0, pet: 0, stay: false }
  const aim = { x: dog.x, y: dog.y }
  const sheep = flock.map((s, i) => {
    const at = { x: 0, y: 0 }
    for (let tries = 0; tries < 30; tries++) {
      at.x = SHEEP_EDGE + ((i * 0.38 + rand() * 0.3) % 1) * (W - SHEEP_EDGE * 2)
      at.y = top + 32 + ((i * 0.62 + rand() * 0.3) % 1) * (H - top - 52)
      if (!inside(at, 40) && !(Math.abs(at.x - fold.x) < 40 && at.y < mouth + 50)) break
    }
    return {
      ...s,
      ...at,
      vx: 0,
      vy: 0,
      dir: rand() < 0.5 ? 1 : -1,
      mood: 'idle',
      timer: Math.floor(between(20, 200)),
      walk: { x: 0, y: 0 },
      scare: 0,
      phase: Math.floor(rand() * 60),
      pet: 0,
      in: false,
      slot: null,
    }
  })
  let wolf = null // { x, y, dir, state: 'creep' | 'flee' }
  let wolves = Math.min(5, round - 1) // still to come
  let wolfIn = 300
  let steps = 0
  let started = false
  let lastIn = -9999
  let run = 0
  const done = () => sheep.every((s) => s.in)

  // round the rocks, and round the outside of the fold (`gapToo`: even at the gap)
  const keepOut = (a, pad, gapToo) => {
    // which way round is shorter, for one walking straight into something
    const slip = (dx, dy, vx, vy) => {
      const side = dx * vy - dy * vx >= 0 ? 1 : -1
      const d = Math.hypot(dx, dy) || 1
      const v = Math.min(1.6, Math.hypot(vx, vy))
      a.x += (-dy / d) * side * v
      a.y += (dx / d) * side * v
    }
    for (const r of rocks) {
      const dx = a.x - r.x
      const dy = (a.y - r.y) * 1.8
      const d = Math.hypot(dx, dy) || 1
      const least = r.r + pad
      if (d < least) {
        a.x = r.x + (dx / d) * least
        a.y = r.y + ((dy / d) * least) / 1.8
        slip(dx, dy / 1.8, a.wx ?? a.vx ?? 0, a.wy ?? a.vy ?? 0)
      }
    }
    if (!inside(a, pad)) return false
    if (!gapToo && a.y > fold.y && Math.abs(a.x - fold.x) < fold.gap - 4) return false
    const ex = (a.x - fold.x) / (fold.rx + pad)
    const ey = (a.y - fold.y) / (fold.ry + pad)
    const e = Math.hypot(ex, ey) || 1
    a.x = fold.x + (ex / e) * (fold.rx + pad)
    a.y = fold.y + (ey / e) * (fold.ry + pad)
    if (gapToo) slip(ex * fold.rx, ey * fold.ry, a.wx ?? 0, a.wy ?? 0)
    return true
  }

  const moveDog = () => {
    const dx = aim.x - dog.x
    const dy = aim.y - dog.y
    const d = Math.hypot(dx, dy)
    const want = dog.stay || d < 3 ? 0 : Math.min(DOG_SPEED, d * 0.08)
    dog.wx = d ? (dx / d) * want : 0 // where he's trying to go
    dog.wy = d ? (dy / d) * want : 0
    dog.vx += ((d ? (dx / d) * want : 0) - dog.vx) * 0.18
    dog.vy += ((d ? (dy / d) * want : 0) - dog.vy) * 0.18
    const from = { x: dog.x, y: dog.y }
    dog.x = clamp(dog.x + dog.vx, DOG_EDGE + 6, W - DOG_EDGE - 6)
    dog.y = clamp(dog.y + dog.vy, top + 8, H - DOG_EDGE)
    keepOut(dog, 7, true)
    const moving = Math.hypot(dog.x - from.x, dog.y - from.y) > 0.15
    dog.still = moving ? 0 : dog.still + 1
    if (moving && Math.abs(dog.vx) > 0.3) dog.dir = Math.sign(dog.vx)
    if (dog.bark > 0) dog.bark--
    if (dog.pet > 0) dog.pet--
  }

  const moveWolf = () => {
    if (!wolf) {
      if (!wolves || !started || done() || --wolfIn > 0) return null
      const side = rand() < 0.5 ? -1 : 1
      wolf = { x: side < 0 ? -18 : W + 18, y: between(top + 60, H - 20), dir: -side, state: 'creep', steps: 0 }
      wolves--
      return 'wolf'
    }
    wolf.steps++
    const free = sheep.filter((s) => !s.in)
    const d = Math.hypot(wolf.x - dog.x, wolf.y - dog.y)
    let tells = null
    if (wolf.state === 'creep' && (d < 44 || (dog.bark > 0 && d < 100))) {
      wolf.state = 'flee'
      tells = 'chased'
    }
    if (wolf.state === 'creep' && !free.length) wolf.state = 'flee'
    if (wolf.state === 'flee') {
      wolf.out ??= wolf.x < W / 2 ? -1 : 1
      wolf.dir = wolf.out
      wolf.x += wolf.out * 2.7
      if (wolf.x < -24 || wolf.x > W + 24) {
        wolf = null
        wolfIn = Math.floor(between(360, 700))
      }
      return tells
    }
    const prey = free.reduce((a, b) => (Math.hypot(b.x - wolf.x, b.y - wolf.y) < Math.hypot(a.x - wolf.x, a.y - wolf.y) ? b : a))
    const dx = prey.x - wolf.x
    const dy = prey.y - wolf.y
    const far = Math.hypot(dx, dy) || 1
    const speed = far < 60 ? 1.25 : 0.55
    wolf.wx = (dx / far) * speed
    wolf.wy = (dy / far) * speed
    wolf.x += wolf.wx
    wolf.y += wolf.wy
    keepOut(wolf, 8, true)
    if (Math.abs(dx) > 2) wolf.dir = Math.sign(dx)
    if (far < 13) {
      // boo: everyone near scatters
      for (const s of free) {
        const sx = s.x - wolf.x
        const sy = s.y - wolf.y
        const sd = Math.hypot(sx, sy) || 1
        if (sd > 80) continue
        s.scare = 1
        s.vx = (sx / sd) * 2.4
        s.vy = (sy / sd) * 2.4
        s.bolt = 45
      }
      wolf.state = 'flee'
      return 'boo'
    }
    return null
  }

  const graze = (s) => {
    if (--s.timer > 0) return
    const next = s.mood === 'idle' ? (rand() < 0.5 ? 'walking' : 'sniff') : s.mood === 'sniff' ? 'eating' : 'idle'
    s.mood = next
    s.timer = Math.floor(next === 'eating' ? between(180, 420) : next === 'walking' ? between(90, 240) : between(50, 180))
    const way = rand() * Math.PI * 2
    s.walk = { x: Math.cos(way) * GRAZE_SPEED, y: Math.sin(way) * GRAZE_SPEED * 0.6 }
  }

  const apart = (s, f) => {
    for (const o of sheep) {
      if (o === s || o.in !== s.in) continue
      const dx = s.x - o.x
      const dy = (s.y - o.y) * 1.8
      const d = Math.hypot(dx, dy)
      if (d > 21) continue
      const push = (1 - d / 21) * 0.7
      f.x += (d ? dx / d : 1) * push
      f.y += (d ? dy / d : 0) * push * 0.7
    }
  }

  // runs from `from` if it's within `reach`; `most`: how much that scares it
  const fleeing = (s, from, reach, most, f) => {
    const dx = s.x - from.x
    const dy = (s.y - from.y) * 1.2
    const d = Math.hypot(dx, dy) || 1
    if (d >= reach) return
    const k = 1 - d / reach
    s.scare = Math.max(s.scare, most * (0.5 + k * 0.5))
    f.x += (dx / d) * (0.6 + k * 2) * most
    f.y += (dy / d) * (0.6 + k * 2) * most
  }

  const moveFree = (s) => {
    const f = { x: 0, y: 0 }
    if (started) fleeing(s, dog, fear * (dog.bark > 0 ? 1.7 : 1), 1, f)
    if (started && dog.stay) fleeing(s, aim, 30, 0.6, f)
    if (wolf?.state === 'creep') fleeing(s, wolf, 34, 0.9, f)
    s.scare *= 0.978
    const running = s.scare > 0.12
    if (running) {
      // stick with the others
      const near = sheep.filter((o) => o !== s && !o.in && Math.hypot(o.x - s.x, o.y - s.y) < 110)
      if (near.length && !(s.bolt > 0)) {
        const cx = near.reduce((n, o) => n + o.x, 0) / near.length - s.x
        const cy = near.reduce((n, o) => n + o.y, 0) / near.length - s.y
        const c = Math.hypot(cx, cy)
        if (c > 25) {
          f.x += (cx / c) * 0.45 * s.scare
          f.y += (cy / c) * 0.45 * s.scare
        }
      }
      const gx = fold.x - s.x
      if (inside(s, 16) && s.y < mouth - 3 && Math.abs(gx) > fold.gap - 4) {
        // up against the side of the fold: round it to the front
        f.x += -Math.sign(gx) * 0.7
        f.y += 1.7
      } else if (s.y > fold.y && Math.hypot(gx, s.y - mouth) < lure + fold.gap) {
        // the gap looks like a way out
        const lined = Math.abs(gx) < fold.gap - 7
        const gy = lined ? fold.y - s.y : mouth + 9 - s.y
        const g = Math.hypot(gx, gy) || 1
        f.x += (gx / g) * 0.95
        f.y += (gy / g) * 0.95
      }
    } else {
      graze(s)
      if (s.mood === 'walking') {
        f.x += s.walk.x
        f.y += s.walk.y
      }
    }
    apart(s, f)
    if (s.bolt > 0) s.bolt--
    const speed = Math.hypot(f.x, f.y)
    const most = running ? SHEEP_SPEED * (0.45 + 0.55 * Math.min(1, s.scare * 1.4)) : 0.4
    const k = speed > most ? most / speed : 1
    const grip = s.bolt > 0 ? 0.04 : 0.14
    s.vx += (f.x * k - s.vx) * grip
    s.vy += (f.y * k - s.vy) * grip
    s.x = clamp(s.x + s.vx, SHEEP_EDGE, W - SHEEP_EDGE)
    s.y = clamp(s.y + s.vy, top + 26, H - 14)
    keepOut(s, 8, false)
    if (s.y < fold.y + fold.ry * 0.62 && inside(s)) {
      s.in = true
      s.slot = slot()
      s.scare = 0
      return true
    }
    return false
  }

  const moveIn = (s) => {
    const f = { x: 0, y: 0 }
    const dx = s.slot.x - s.x
    const dy = s.slot.y - s.y
    const d = Math.hypot(dx, dy)
    if (s.settled) graze(s)
    else if (d > 4) {
      f.x = (dx / d) * 0.7
      f.y = (dy / d) * 0.7
    } else s.settled = true
    apart(s, f)
    s.vx += (f.x * 0.7 - s.vx) * 0.14
    s.vy += (f.y * 0.7 - s.vy) * 0.14
    s.x += s.vx
    s.y += s.vy
    // keep off the walls
    const ex = (s.x - fold.x) / (fold.rx * 0.76)
    const ey = (s.y - fold.y - 4) / (fold.ry * 0.74)
    const e = Math.hypot(ex, ey)
    if (e > 1) {
      s.x = fold.x + (ex / e) * fold.rx * 0.76
      s.y = fold.y + 4 + (ey / e) * fold.ry * 0.74
    }
  }

  return {
    dog,
    sheep,
    fold,
    rocks,
    aim,
    get wolf() {
      return wolf
    },
    get steps() {
      return steps
    },
    get done() {
      return done()
    },
    /** Where the crook is. */
    follow(x, y) {
      aim.x = x
      aim.y = y
      started = true
    },
    /** Tell Shep to stay, or to come on again. Returns whether he's staying. */
    toggleStay() {
      dog.stay = !dog.stay
      return dog.stay
    },
    /** A whistle: Shep barks, and they run from further off. */
    whistle() {
      started = true
      dog.bark = BARK_STEPS
    },
    /**
     * One step. Returns { came: the sheep that went in just now, together: how
     * many have gone in one after another, news: null, 'wolf' (he's here),
     * 'chased' (Shep saw him off) or 'boo' (he got to them) }.
     */
    update() {
      const came = []
      if (started && !done()) steps++
      moveDog()
      const news = moveWolf()
      for (const s of sheep) {
        if (s.pet > 0) {
          s.pet--
          continue
        }
        if (s.in) moveIn(s)
        else if (moveFree(s)) {
          came.push(s)
          run = steps - lastIn < TOGETHER_STEPS ? run + 1 : 1
          lastIn = steps
        }
        const v = Math.hypot(s.vx, s.vy)
        s.moving = v > 0.14
        s.running = v > 0.55
        if (Math.abs(s.vx) > 0.2) s.dir = Math.sign(s.vx)
      }
      return { came, together: run, news }
    },
  }
}

/** Screen pixels to each of the field's: the title's, or a bit smaller where the field would be cramped. */
export const farmScale = () => Math.max(2, Math.min(Math.round(window.innerHeight / 270), Math.floor(window.innerWidth / 128)))
