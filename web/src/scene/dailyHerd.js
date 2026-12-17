// The daily, acted out on the meadow behind the questions.
//
//  Herd answer   you walk back to your flock and more sheep run in to join it
//                (more for a more popular answer)
//  Stray answer  you wander away from the flock and the zipper on your sheep
//                costume opens (more for a rarer answer), showing the wolf inside
//  End of day    the wolf bursts out and eats sheep: how many depends on how
//                much wolf is showing, and it gets fatter with every one
import { canvas, flipped, px } from './pixels'
import { MAX_FAT, WOLF_FUR, wolfFrames } from './wolf'

const SHEEP_FEET = 26 // rows from the top of a sheep/wolf sprite to below its feet
const ROWS = 4
const SHEEP_SPEED = 0.45
const PLAYER_SPEED = 0.5
const UNZIP_SPEED = 0.004 // costume fraction per step (a full unzip takes ~4s)
const CHOMP_STEPS = 30

const arrived = (a) => Math.abs(a.x - a.tx) < 0.01

// ---- the costume: your sheep sprite with a zipper along its side ----------

const ZIP_HEAD = 20 // the zipper runs along the fleece from behind the head...
const ZIP_TAIL = 3 // ...to the tail (columns of the right-facing sprite)
const ZIP_ROW = 14 // ...through the middle of the body
const TEETH = [px('#3a3a3a'), px('#e0b030')]
const PULL = px('#ffd23a')
const FUR = px(WOLF_FUR.grey)
const FUR_DARK = px(WOLF_FUR.dark)
const EYE = px(WOLF_FUR.eye)
const FANG = px('#ffffff')
const INK = px('#1e1b26')

const pixelsOf = new WeakMap()
function readPixels(frame) {
  if (!pixelsOf.has(frame)) {
    const g = frame.getContext('2d', { willReadFrequently: true })
    pixelsOf.set(frame, new Uint32Array(g.getImageData(0, 0, frame.width, frame.height).data.buffer.slice(0)))
  }
  return pixelsOf.get(frame)
}

/** The sheep frame with the zipper opened by f (0 = shut, 1 = all the way). */
function costume(frame, f) {
  const N = frame.width
  const src = readPixels(frame)
  const out = src.slice()
  const at = (x, y) => (x >= 0 && y >= 0 && x < N && y < N ? y * N + x : -1)
  const set = (x, y, c) => {
    const i = at(x, y)
    if (i >= 0) out[i] = c
  }
  const solid = (x, y) => at(x, y) >= 0 && src[at(x, y)] >>> 24 > 0
  // the body bobs up a pixel while walking: follow it
  let top = 0
  while (top < N && !solid(12, top)) top++
  const row = ZIP_ROW + (top - 4)
  const pull = ZIP_HEAD - f * (ZIP_HEAD - ZIP_TAIL)
  const openAt = (x) => (x < pull ? -1 : 0.5 + 6 * f * ((x - pull) / (ZIP_HEAD - pull + 0.001)) ** 0.7)
  // inside the fleece (not on its dark outline)
  const inner = (x, y) => solid(x, y) && solid(x - 1, y) && solid(x + 1, y) && solid(x, y - 1) && solid(x, y + 1)

  for (let x = ZIP_TAIL; x <= ZIP_HEAD; x++) {
    const hw = openAt(x)
    if (hw < 0) {
      if (inner(x, row)) set(x, row, TEETH[x & 1]) // closed teeth
      continue
    }
    for (let dy = -Math.ceil(hw) - 1; dy <= Math.ceil(hw) + 1; dy++) {
      const y = row + dy
      if (!inner(x, y)) continue
      if (Math.abs(dy) <= hw) set(x, y, Math.abs(dy) < hw * 0.35 && hw > 2 ? FUR_DARK : FUR)
      else set(x, y, TEETH[(x + y) & 1]) // teeth along both edges of the gap
    }
  }
  if (f > 0 && f < 1) {
    // the pull tab
    const x = Math.round(pull)
    set(x - 1, row - 1, INK)
    set(x, row - 1, PULL)
    set(x, row, PULL)
    set(x, row + 1, PULL)
    set(x, row + 2, INK)
    set(x + 1, row, INK)
  }
  if (f >= 0.35) {
    // wolf ears push up through the wool behind the head
    for (const ex of [ZIP_HEAD - 6, ZIP_HEAD - 2]) {
      let y0 = 0
      while (y0 < N && !solid(ex, y0)) y0++
      set(ex - 1, y0, INK)
      set(ex - 1, y0 - 1, INK)
      set(ex, y0, FUR)
      set(ex, y0 - 1, FUR)
      set(ex, y0 - 2, INK)
      set(ex + 1, y0, FUR)
      set(ex + 1, y0 - 1, INK)
      set(ex + 2, y0, INK)
    }
  }
  if (f >= 0.5) {
    // a yellow eye in the gap, then a toothy grin
    set(ZIP_HEAD - 3, row - 1, EYE)
    set(ZIP_HEAD - 2, row - 1, EYE)
    set(ZIP_HEAD - 1, row - 1, INK)
  }
  if (f >= 0.75) {
    for (let x = ZIP_HEAD - 5; x <= ZIP_HEAD - 1; x++) set(x, row + 2, x & 1 ? FANG : INK)
  }
  const c = canvas(N, N)
  const g = c.getContext('2d')
  const img = g.createImageData(N, N)
  new Uint32Array(img.data.buffer).set(out)
  g.putImageData(img, 0, 0)
  return c
}

// the empty sheep costume left lying on the grass
function fleecePile() {
  const w = 22
  const h = 7
  const c = canvas(w, h)
  const g = c.getContext('2d')
  const img = g.createImageData(w, h)
  const cells = new Uint32Array(img.data.buffer)
  const inside = (x, y) => ((x + 0.5 - 11) / 10.5) ** 2 + ((y + 0.5 - 7) / 6) ** 2 <= 1
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!inside(x, y)) continue
      const edge = !inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1)
      cells[y * w + x] = edge ? INK : (x + y * 3) % 5 === 0 ? px('#a7a7a7') : px('#e3e3e3')
    }
  }
  for (let x = 15; x < 20; x++) for (let y = 3; y < 6; y++) if (inside(x, y)) cells[y * w + x] = px('#b4a780') // the face
  cells[4 * w + 17] = INK
  for (let x = 4; x < 14; x++) cells[2 * w + x] = TEETH[x & 1] // the open zipper
  g.putImageData(img, 0, 0)
  return c
}

function drawMarker(g, x, y) {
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

export function createDailyHerd({ world, sheepArt, rand, from = [] }) {
  const between = (a, b) => a + rand() * (b - a)
  const costumes = new Map()
  const fleece = fleecePile()
  let geo
  let flock = []
  let player
  let pile = null // where the costume was left
  let puffs = []
  let queue = []
  let task = null
  let shown = null
  let time = 0

  function layout(w) {
    const { W, H, groundY } = w
    const gap = Math.max(3, Math.floor((H - groundY - 4) / (ROWS + 1)))
    const lines = Array.from({ length: ROWS }, (_, r) => groundY + 1 + r * gap)
    const crowdMax = Math.max(24, Math.round(W * 0.5) - 24)
    const cx = (-10 + crowdMax) / 2
    const slots = []
    for (let r = 0; r < ROWS; r++) {
      for (let x = -10 + (r % 2) * 4; x <= crowdMax; x += 9) slots.push({ x, line: lines[r], r })
    }
    // fill from the middle of the crowd outwards
    slots.sort((a, b) => Math.abs(a.x - cx) + Math.abs(a.r - 1.5) * 5 - (Math.abs(b.x - cx) + Math.abs(b.r - 1.5) * 5))
    const front = Math.min(H - 2, groundY + 1 + ROWS * gap)
    const homeX = Math.round(cx)
    const maxX = W - 34
    geo = { W, H, slots, front, homeX, awayX: (r) => Math.round(homeX + (0.3 + 0.7 * r) * Math.max(0, maxX - homeX)) }
  }
  layout(world)

  const slotFor = (i) => {
    const s = geo.slots[i % geo.slots.length]
    const layer = Math.floor(i / geo.slots.length) // more sheep than room: pack them in tighter
    return { x: s.x + layer * 3, line: s.line + layer }
  }

  const newSheep = (i, start) => {
    const slot = slotFor(i)
    return { x: start?.x ?? slot.x, line: slot.line, tx: slot.x, dir: 1, delay: 0, moving: false, turnAt: Math.floor(between(200, 900)) }
  }

  const newPlayer = (x) => ({ x, tx: x, dir: 1, f: 0, mode: 'sheep', fat: 0, chomp: 0, moving: false, line: geo.front })

  // jump straight to a target (first load, or after a resize)
  function snap(t) {
    const eaten = t.feast ? t.eaten : 0
    flock = Array.from({ length: Math.max(0, t.herd - eaten) }, (_, i) => newSheep(i + eaten))
    const x = t.wolf > 0 && !t.feast ? geo.awayX(t.lastRarity ?? 0.5) : geo.homeX
    player = newPlayer(x)
    player.f = t.wolf
    if (t.wolf >= 0.999 || (t.feast && t.eaten > 0)) {
      player.mode = 'wolf'
      player.fat = Math.min(MAX_FAT, Math.ceil(eaten / 2.5))
      pile = { x: x + 4 }
    }
    queue = []
    task = null
  }

  // ---- tasks, run one after another ----
  const walkTo = (x) => ({
    start: () => (player.tx = Math.max(-4, Math.min(geo.W - 30, x))),
    step: () => arrived(player),
  })

  const spawn = (n) => ({
    start() {
      for (let k = 0; k < n; k++) {
        const s = newSheep(flock.length)
        const fromLeft = rand() < 0.7 // most come from the far side of the flock
        s.x = fromLeft ? -34 - k * 6 : geo.W + 4 + k * 6
        s.delay = k * 18
        flock.push(s)
      }
    },
    step: () => flock.every((s) => arrived(s) && s.delay <= 0),
  })

  const reveal = () => {
    player.mode = 'wolf'
    player.f = 1
    pile = { x: player.x + 4 }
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

  const feast = (eaten) => {
    let left = eaten
    let total = 0
    let prey = null
    return {
      step() {
        if (player.mode === 'sheep') {
          if (eaten === 0) return true
          // any wolf showing at all bursts out to eat
          player.f = Math.min(1, player.f + 0.02)
          if (player.f >= 1) reveal()
          return false
        }
        if (player.chomp > 0) {
          if (--player.chomp === 0) {
            puff(prey.x + 16, prey.line - 12, 22)
            flock = flock.filter((s) => s !== prey)
            total++
            left--
            player.fat = Math.min(MAX_FAT, Math.ceil(total / 2.5))
            prey = null
          }
          return false
        }
        if (prey && !arrived(player)) return false
        if (prey) {
          player.dir = prey.x < player.x ? -1 : 1
          player.chomp = CHOMP_STEPS
          return false
        }
        if (left <= 0 || !flock.length) {
          player.tx = geo.homeX
          return true
        }
        prey = flock.reduce((a, b) => (Math.abs(a.x - player.x) < Math.abs(b.x - player.x) ? a : b))
        // stop with the wolf's head over the sheep
        player.tx = Math.max(-4, Math.min(geo.W - 30, prey.x + (prey.x < player.x ? 14 : -14)))
        return false
      },
    }
  }

  function puff(x, y, n) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2
      puffs.push({ x, y, vx: Math.cos(a) * between(0.3, 1), vy: Math.sin(a) * between(0.2, 0.7) - 0.3, life: between(25, 50) })
    }
  }

  // ---- public ----
  return {
    setTarget(t) {
      if (!shown) {
        const fresh = !t.feast && t.wolf === 0 && t.herd <= 3
        if (fresh) {
          // the meadow sheep you were watching gather into your flock
          player = newPlayer(from[1]?.x ?? geo.homeX)
          player.tx = geo.homeX
          flock = Array.from({ length: t.herd }, (_, i) => {
            const s = newSheep(i)
            s.x = from[0] && i === 0 ? from[0].x : rand() < 0.5 ? -34 - i * 10 : geo.W + 4 + i * 10
            return s
          })
        } else snap(t)
        shown = t
        return
      }
      if (t.herd > shown.herd) queue.push(walkTo(geo.homeX), spawn(t.herd - shown.herd))
      if (t.wolf > shown.wolf + 1e-6) queue.push(walkTo(geo.awayX(t.lastRarity ?? 0.5)), unzip(t.wolf))
      if (t.feast && !shown.feast) queue.push(feast(t.eaten))
      shown = t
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

      const speed = player.mode === 'wolf' ? 0.8 - player.fat * 0.08 : PLAYER_SPEED
      const move = (a, v) => {
        const dx = a.tx - a.x
        a.moving = Math.abs(dx) > v
        if (a.moving) {
          a.x += Math.sign(dx) * v
          a.dir = Math.sign(dx)
        } else a.x = a.tx
      }
      move(player, speed)
      for (const s of flock) {
        if (s.delay > 0) {
          s.delay--
          continue
        }
        move(s, SHEEP_SPEED)
        if (!s.moving && --s.turnAt <= 0) {
          s.dir *= -1 // idle sheep look about now and then
          s.turnAt = Math.floor(between(200, 900))
        }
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
      for (const s of flock) {
        list.push({
          y: s.line,
          draw(g) {
            const art = sheepArt[s.dir]
            const frame = s.moving ? art.run[Math.floor((time + s.line * 3) / 8) % 4] : art.run[3]
            g.drawImage(frame, Math.round(s.x), s.line - SHEEP_FEET)
          },
        })
      }
      if (pile) list.push({ y: player.line - 0.5, draw: (g) => g.drawImage(fleece, Math.round(pile.x), player.line - fleece.height) })
      list.push({
        y: player.line,
        draw(g) {
          const x = Math.round(player.x)
          const top = player.line - SHEEP_FEET
          if (player.mode === 'wolf') {
            const art = wolfFrames(player.fat)[player.dir]
            const frame = player.chomp
              ? Math.floor(player.chomp / 8) % 2
                ? art.howl
                : art.stand
              : player.moving
                ? art.run[Math.floor(time / 8) % 2]
                : art.stand
            g.drawImage(frame, x, top)
          } else {
            const i = player.moving ? Math.floor(time / 8) % 4 : 3
            const q = Math.round(player.f * 40)
            const key = `${i}:${q}:${player.dir}`
            if (!costumes.has(key)) {
              const c = costume(sheepArt[1].run[i], q / 40)
              costumes.set(key, player.dir === 1 ? c : flipped(c))
            }
            g.drawImage(costumes.get(key), x, top)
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
