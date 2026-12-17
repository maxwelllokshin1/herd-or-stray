import { hash, loopNoise, paint, px, seeded } from './pixels'

// Every layer is pre-painted once into a strip that loops every `period`
// pixels, then just slid sideways at its own `speed` (parallax).

const SKY = ['#2f86e8', '#46a0f2', '#64b6f8', '#86caff', '#ade0ff'].map(px)

const clamp01 = (v) => Math.max(0, Math.min(1, v))

// Picks between a list of colours by t in [0,1] as clean, solid bands
// (no dithering, so nothing looks grainy).
function ramp(colours, t) {
  return colours[Math.min(colours.length - 1, Math.floor(clamp01(t) * colours.length))]
}

function surfaceOf(period, rand, base, amp, waves) {
  const n = loopNoise(period, rand, waves)
  return n.map((v) => base - amp * v)
}

function slopeAt(surface, x) {
  const p = surface.length
  return surface[(x + 1) % p] - surface[(x - 1 + p) % p]
}

function farMountains(H, rand) {
  const period = 1400
  const surface = surfaceOf(period, rand, H * 0.46, H * 0.11, [[2, 1], [3, 0.7], [5, 0.45], [9, 0.25], [17, 0.12], [37, 0.05]])
  const shades = ['#8fa8e0', '#7290d0', '#5a78bd'].map(px)
  const snow = px('#eef4ff')
  const haze = px('#a3bdf0')
  // slope averaged over a wide window, so faces are broad, not stripy
  const smooth = new Float32Array(period)
  for (let x = 0; x < period; x++) {
    let sum = 0
    for (let d = -8; d <= 8; d++) sum += slopeAt(surface, (x + d + period) % period)
    smooth[x] = sum / 17
  }
  const canvas = paint(period, H, (x, y) => {
    const s = surface[x]
    if (y < s) return 0
    // lit (left-facing) and shaded faces; sampling the slope further right
    // the deeper we go slants the boundary like a ridge's shadow
    const slope = smooth[(x + Math.round((y - s) * 0.5)) % period]
    const shade = slope < -0.12 ? shades[0] : slope > 0.12 ? shades[2] : shades[1]
    // snow caps on the highest peaks, a paler band of haze lower down
    if (s < H * 0.37 && y - s < (H * 0.37 - s) * 0.6) return snow
    return y - s > H * 0.11 ? haze : shade
  })
  return { canvas, period, speed: 0.06, surface }
}

function nearMountains(H, rand) {
  const period = 1100
  const surface = surfaceOf(period, rand, H * 0.54, H * 0.085, [[2, 1], [4, 0.6], [7, 0.4], [13, 0.2], [29, 0.08]])
  const greens = ['#5fa86a', '#468f58', '#357a4a'].map(px)
  const rim = px('#7cc27e')
  const heather = px('#9a5fa8')
  const haze = px('#6fa98a')
  const smooth = new Float32Array(period)
  for (let x = 0; x < period; x++) {
    let sum = 0
    for (let d = -6; d <= 6; d++) sum += slopeAt(surface, (x + d + period) % period)
    smooth[x] = sum / 13
  }
  const canvas = paint(period, H, (x, y) => {
    const s = Math.round(surface[x])
    if (y < s) return 0
    if (y === s) return rim
    const depth = y - s
    // solid heather patches (blocky, not speckled)
    if (hash(x >> 4, (y + (x >> 3)) >> 2, 4) < 0.08) return heather
    if (depth > H * 0.12) return haze
    const slope = smooth[(x + Math.round(depth * 0.5)) % period]
    return slope < -0.1 ? greens[0] : slope > 0.1 ? greens[2] : greens[1]
  })
  return { canvas, period, speed: 0.12, surface }
}

// Patchwork fields split by hedgerows and stone walls (inspo2, inspo4).
function farHills(H, rand) {
  const period = 1000
  const surface = surfaceOf(period, rand, H * 0.6, H * 0.035, [[2, 1], [3, 0.6], [7, 0.3]])
  const fields = ['#78c83c', '#5cb432', '#94d448', '#4ea22e', '#b0dc58', '#e0c44a', '#88cc40'].map(px)
  const hedge = px('#2e7a26')
  const wall = px('#c8c8bc')
  const rim = px('#a8e86a')

  // field edges along x, wrapping cleanly at the period
  const edges = new Uint8Array(period)
  const fieldOf = new Uint16Array(period)
  let id = 0
  for (let x = 0; x < period; ) {
    edges[x] = 1
    const w = 18 + Math.floor(rand() * 30)
    for (let i = 0; i < w && x < period; i++, x++) fieldOf[x] = id
    id++
  }

  const canvas = paint(period, H, (x, y) => {
    const s = Math.round(surface[x])
    if (y < s) return 0
    if (y === s) return rim
    const f = fieldOf[x]
    const bandH = 5 + Math.floor(hash(f, 0, 6) * 4)
    const shifted = y - s + Math.floor(hash(f, 1, 6) * bandH)
    const band = Math.floor(shifted / bandH)
    const isWall = hash(f, band, 8) < 0.3
    const field = fields[Math.floor(hash(f, band, 7) * fields.length)]
    const boundary = edges[x] || shifted % bandH === 0
    if (!boundary) return field
    if (isWall) return wall // stone wall
    return hedge
  })
  return { canvas, period, speed: 0.25, surface }
}

function midHills(H, rand) {
  const period = 900
  const surface = surfaceOf(period, rand, H * 0.7, H * 0.045, [[2, 1], [3, 0.7], [5, 0.3], [11, 0.1]])
  const greens = ['#7ede46', '#66cc3a', '#52b832'].map(px)
  const rim = px('#b0f070')
  const wall = px('#d6d6cc')
  const canvas = paint(period, H, (x, y) => {
    const s = Math.round(surface[x])
    if (y < s) return 0
    if (y === s) return rim
    const depth = y - s
    // dry-stone walls running along the hillside in places
    const wallDepth = Math.round(8 + 3 * Math.sin(x / 37))
    if (depth === wallDepth && hash(x >> 6, 0, 10) < 0.6) return wall
    const slope = slopeAt(surface, x)
    return ramp(greens, 0.3 + slope * 0.4 + depth / (H * 0.25))
  })
  return { canvas, period, speed: 0.5, surface }
}

function meadow(H, groundY) {
  const period = 512
  const greens = ['#5ccc34', '#4cbc2c', '#3eaa26'].map(px)
  const rim = px('#a0f064')
  const canvas = paint(period, H, (x, y) => {
    if (y < groundY) return 0
    if (y === groundY) return rim
    return ramp(greens, (y - groundY) / (H - groundY))
  })
  return { canvas, period, speed: 1 }
}

export function buildWorld(W, H) {
  const rand = seeded(2024)
  const groundY = Math.round(H * 0.8)
  const sky = paint(W, H, (x, y) => ramp(SKY, y / (H * 0.6)))
  return {
    W,
    H,
    groundY,
    sky,
    farMountains: farMountains(H, rand),
    nearMountains: nearMountains(H, rand),
    farHills: farHills(H, rand),
    midHills: midHills(H, rand),
    meadow: meadow(H, groundY),
  }
}
