// The meadow from high in the sky, as pixel art: patchwork fields split by
// stone walls and hedges, a winding path, a pond, trees seen from above and
// flowers in the grass. Painted once for the screen's size.
import { canvas, hash, seeded } from '../scene/pixels'

const GRASS = ['#56c232', '#4cb42c', '#62cc3a', '#45a828', '#6cd444']
const FIELD_TINTS = ['#5fc634', '#4fb22b', '#78d24a', '#9ccf4a', '#47a62a', '#d8c45a']

export function paintField(W, H, seed = 7) {
  const rand = seeded(seed)
  const c = canvas(W, H)
  const g = c.getContext('2d')
  const img = g.createImageData(W, H)
  const px = img.data
  const set = (x, y, hex) => {
    if (x < 0 || y < 0 || x >= W || y >= H) return
    const i = (y * W + x) * 4
    const n = parseInt(hex.slice(1), 16)
    px[i] = n >> 16
    px[i + 1] = (n >> 8) & 255
    px[i + 2] = n & 255
    px[i + 3] = 255
  }

  // fields: wavy walls across and down split the meadow into patches
  const cols = [0, ...Array.from({ length: Math.max(1, Math.round(W / 70)) }, (_, i) => Math.round(((i + 1) * W) / (Math.round(W / 70) + 1) + (rand() - 0.5) * 20)), W]
  const rows = [0, ...Array.from({ length: Math.max(1, Math.round(H / 60)) }, (_, i) => Math.round(((i + 1) * H) / (Math.round(H / 60) + 1) + (rand() - 0.5) * 16)), H]
  const wob = (v, t, k) => v + Math.round(Math.sin(t / 17 + k) * 3 + Math.sin(t / 7 + k * 2) * 1.2)
  const colAt = (y) => cols.map((x, k) => (k === 0 || k === cols.length - 1 ? x : wob(x, y, k)))
  const rowAt = (x) => rows.map((y, k) => (k === 0 || k === rows.length - 1 ? y : wob(y, x, k + 9)))
  const fieldOf = (x, y) => {
    const cx = colAt(y).findIndex((v, k, a) => x >= v && x < (a[k + 1] ?? W + 1))
    const ry = rowAt(x).findIndex((v, k, a) => y >= v && y < (a[k + 1] ?? H + 1))
    return [cx, ry]
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const [fx, fy] = fieldOf(x, y)
      const tint = FIELD_TINTS[Math.floor(hash(fx, fy, 3) * FIELD_TINTS.length)]
      // mown stripes in some fields, speckled grass in the rest
      const striped = hash(fx, fy, 5) < 0.35
      let colour = tint
      if (striped) colour = Math.floor((x + y) / 4) % 2 ? tint : GRASS[3]
      else if (hash(x >> 1, y >> 1, 11) < 0.18) colour = GRASS[Math.floor(hash(x, y, 12) * GRASS.length)]
      set(x, y, colour)
    }
  }
  // the walls (stone, dotted) and hedges (thick, dark green)
  for (let k = 1; k < cols.length - 1; k++) {
    const hedge = hash(k, 0, 21) < 0.5
    for (let y = 0; y < H; y++) {
      const x = colAt(y)[k]
      if (hedge) {
        for (let d = -1; d <= 1; d++) set(x + d, y, d === -1 ? '#2f7f24' : '#256b1d')
      } else set(x, y, hash(x, y, 22) < 0.5 ? '#d2d2c8' : '#a8a89e')
    }
  }
  for (let k = 1; k < rows.length - 1; k++) {
    const hedge = hash(0, k, 23) < 0.5
    for (let x = 0; x < W; x++) {
      const y = rowAt(x)[k]
      if (hedge) {
        for (let d = -1; d <= 1; d++) set(x, y + d, d === -1 ? '#2f7f24' : '#256b1d')
      } else set(x, y, hash(x, y, 24) < 0.5 ? '#d2d2c8' : '#a8a89e')
    }
  }

  // a sandy path winding down the meadow
  const pathX = (y) => Math.round(W * 0.22 + Math.sin(y / 34) * W * 0.06 + Math.sin(y / 13) * 2)
  for (let y = 0; y < H; y++) {
    const x0 = pathX(y)
    for (let d = -2; d <= 2; d++) set(x0 + d, y, Math.abs(d) === 2 ? '#c9a46a' : hash(x0 + d, y, 31) < 0.2 ? '#d9bb80' : '#e6cc92')
  }

  // a pond
  const pond = { x: W * (0.72 + rand() * 0.12), y: H * (0.68 + rand() * 0.15), rx: Math.max(8, W * 0.06), ry: Math.max(6, H * 0.05) }
  for (let y = Math.floor(pond.y - pond.ry - 2); y <= pond.y + pond.ry + 2; y++) {
    for (let x = Math.floor(pond.x - pond.rx - 2); x <= pond.x + pond.rx + 2; x++) {
      const d = ((x - pond.x) / pond.rx) ** 2 + ((y - pond.y) / pond.ry) ** 2
      if (d <= 0.78) set(x, y, d < 0.3 && hash(x, y, 41) < 0.06 ? '#bfe6ff' : '#3f8fd8')
      else if (d <= 1) set(x, y, '#68aee8')
      else if (d <= 1.25) set(x, y, '#c9a46a') // muddy bank
    }
  }

  // flowers and rocks in the grass
  for (let i = 0; i < (W * H) / 90; i++) {
    const x = Math.floor(rand() * W)
    const y = Math.floor(rand() * H)
    const r = rand()
    set(x, y, r < 0.4 ? '#fff6d8' : r < 0.7 ? '#ffd23a' : r < 0.85 ? '#f7a8c8' : '#9a5fa8')
  }
  g.putImageData(img, 0, 0)

  // trees from above: a shadow, then a round crown lit from the top left
  const trees = Math.round((W * H) / 2600)
  for (let i = 0; i < trees; i++) {
    const x = Math.round(rand() * W)
    const y = Math.round(rand() * H)
    const r = 4 + Math.round(rand() * 4)
    disc(g, x + 2, y + 3, r, 'rgba(20, 60, 20, 0.35)')
    disc(g, x, y, r, '#2e7d2a')
    disc(g, x - 1, y - 1, r - 1, '#3f9a34')
    disc(g, x - Math.ceil(r / 3), y - Math.ceil(r / 3), Math.max(1, Math.floor(r / 2.5)), '#5cb846')
  }
  return c
}

function disc(g, cx, cy, r, colour) {
  g.fillStyle = colour
  for (let y = -r; y <= r; y++) {
    const half = Math.round(Math.sqrt(r * r - y * y))
    g.fillRect(cx - half, cy + y, half * 2 + 1, 1)
  }
}
