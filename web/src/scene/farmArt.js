// What your farm earns as you rise through the ranks (daily/ranks.js), drawn
// here pixel by pixel like the rest of the countryside: shamrocks, a high cross, a rainbow, and golden wool for one lucky ram.
// (The sheepdog is in dogArt.js, the shepherd's home in homeArt.js.)
import { canvas, sprite } from './pixels'

const K = '#2a1d3a'

// ---- a high cross: a ringed stone cross, mossy at the foot
const CROSS = sprite(
  [
    '......kkk......',
    '.....kGGgk.....',
    '.....kGgsk.....',
    '...kkkGgskkk...',
    '..kGgkGgskgsk..',
    '.kGk.kGgsk.ksk.',
    'kkkkkkGgskkkkkk',
    'kGGGGGGsGGGGgsk',
    'kGgggggssggggsk',
    'kkkkkkGgskkkkkk',
    '.kGk.kGgsk.ksk.',
    '..kGgkGgskgsk..',
    '...kkkGsskkk...',
    '.....kGgsk.....',
    '.....kGsgk.....',
    '.....kGgsk.....',
    '.....kGssk.....',
    '.....kGgsk.....',
    '.....kGgsk.....',
    '....kkGsskk....',
    '...kGGgggssk...',
    '..kGgmggsmmsk..',
    '..kmmmgsmmmmk..',
    '..kkkkkkkkkkk..',
  ],
  { k: K, G: '#c9c8c0', g: '#a3a397', s: '#7c7c78', m: '#4c9a3c' },
)

// ---- a patch of shamrocks, swaying
const SHAMROCKS = [
  ['.kk......kk..', 'kggk.kk.kggk.', 'kgdgkggkgdggk', '.kdkgddgkkdk.', '..d.kgdgk.d..', '..d..kdk..d..'],
  ['..kk......kk.', '.kggk.kk.kggk', 'kgdgkggkgdggk', '.kdkgddgkkdk.', '..d.kgdgk.d..', '..d..kdk..d..'],
].map((rows) => sprite(rows, { k: '#1f6a2c', g: '#7fe05a', d: '#2f8a3a' }))

const BANDS = ['#e84a2e', '#ff8a00', '#ffd23a', '#4cbc2c', '#3f7fd0', '#a05ac0']

/** A rainbow, `w` pixels across: arcs of hard-edged bands. */
export function rainbow(w) {
  const r = Math.round(w / 2)
  const c = canvas(r * 2 + 1, r + 1)
  const g = c.getContext('2d')
  const thick = Math.max(2, Math.round(r / 34))
  BANDS.forEach((colour, i) => {
    const outer = r - i * thick
    const inner = outer - thick
    g.fillStyle = colour
    for (let y = 0; y <= outer; y++) {
      const o = Math.round(Math.sqrt(outer * outer - y * y))
      const n = y < inner ? Math.round(Math.sqrt(inner * inner - y * y)) : 0
      g.fillRect(r - o, r - y, o - n, 1)
      g.fillRect(r + n, r - y, o - n, 1)
    }
  })
  return c
}

/** Everything but the rainbow (its size depends on the screen). */
export function farmArt() {
  return {
    cross: CROSS,
    shamrocks: SHAMROCKS,
  }
}
