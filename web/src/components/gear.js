import gearUrl from '../assets/sprites/gear.png'

// gear.png is a 32x32 pixel-art gear seen at an angle: a grey top face, a
// darker side underneath, black outlines, 8 teeth. Rotating the image itself
// would spin the side face too, so the turning gear is redrawn the way the
// original is built (teeth behind a black-rimmed body, side showing below),
// in the original's three colours. Measurements are from gear.png.
const N = 32
const CX = 16
const CY = 15
const SQUASH = 0.57 // how flattened the top face is (seen at an angle)
const BODY_R = 11
const TOOTH_R = 15.5
const TOOTH_HALF_WIDTH = 2
const HOLE_R = 3.2
const THICKNESS = 2
const TEETH = 8

function loadPalette() {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      const c = document.createElement('canvas')
      c.width = N
      c.height = N
      const g = c.getContext('2d', { willReadFrequently: true })
      g.imageSmoothingEnabled = false
      g.drawImage(img, 0, 0, N, N)
      const d = g.getImageData(0, 0, N, N).data
      const counts = new Map()
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] < 128) continue
        const key = `${d[i]},${d[i + 1]},${d[i + 2]}`
        counts.set(key, (counts.get(key) ?? 0) + 1)
      }
      const colours = [...counts.keys()]
        .map((k) => k.split(',').map(Number))
        .sort((a, b) => a[0] + a[1] + a[2] - (b[0] + b[1] + b[2]))
      const outline = colours[0]
      const top = colours[colours.length - 1]
      const side = colours.length > 2 ? colours[Math.floor(colours.length / 2)] : top.map((v) => v * 0.6)
      resolve({ outline, side, top })
    }
    img.onerror = reject
    img.src = gearUrl
  })
}

function frame(palette, phase) {
  const inside = (x, y) => x >= 0 && y >= 0 && x < N && y < N
  const polar = (x, y) => {
    const u = x + 0.5 - CX
    const v = (y + 0.5 - CY) / SQUASH
    return { u, v, r: Math.hypot(u, v) }
  }
  const grid = (test) => {
    const g = new Uint8Array(N * N)
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) g[y * N + x] = test(x, y) ? 1 : 0
    return g
  }
  const at = (g, x, y) => inside(x, y) && g[y * N + x] === 1

  const hole = grid((x, y) => polar(x, y).r < HOLE_R)
  const body = grid((x, y) => {
    const { r } = polar(x, y)
    return r >= HOLE_R && r <= BODY_R
  })
  const teeth = grid((x, y) => {
    if (at(body, x, y) || at(hole, x, y)) return false
    const { u, v } = polar(x, y)
    for (let k = 0; k < TEETH; k++) {
      const a = phase + (k * Math.PI * 2) / TEETH - Math.PI / 2
      const radial = u * Math.cos(a) + v * Math.sin(a)
      const tangent = -u * Math.sin(a) + v * Math.cos(a)
      if (radial > 0 && radial <= TOOTH_R && Math.abs(tangent) <= TOOTH_HALF_WIDTH) return true
    }
    return false
  })
  const face = (x, y) => at(body, x, y) || at(teeth, x, y)
  const below = (g, x, y) => {
    for (let d = 1; d <= THICKNESS; d++) if (at(g, x, y - d)) return true
    return false
  }
  const side = grid((x, y) => !face(x, y) && !at(hole, x, y) && (below(body, x, y) || below(teeth, x, y)))
  const solid = (x, y) => face(x, y) || at(side, x, y)
  const neighbours = (x, y) => [
    [x - 1, y],
    [x + 1, y],
    [x, y - 1],
    [x, y + 1],
  ]

  const img = new ImageData(N, N)
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      let c = null
      if (at(body, x, y)) {
        // the body's black rim sits over the teeth and its own side
        c = neighbours(x, y).some(([a, b]) => !at(body, a, b)) ? palette.outline : palette.top
      } else if (at(teeth, x, y)) c = palette.top
      else if (at(side, x, y)) c = palette.side
      else if (neighbours(x, y).some(([a, b]) => solid(a, b))) c = palette.outline
      if (c) img.data.set([...c, 255], (y * N + x) * 4)
    }
  }
  return img
}

// Frames covering one tooth's worth of turning (it then repeats seamlessly).
export async function loadGearFrames(count = 6) {
  const palette = await loadPalette()
  const step = (Math.PI * 2) / TEETH / count
  return Array.from({ length: count }, (_, i) => frame(palette, i * step))
}

export { gearUrl }
