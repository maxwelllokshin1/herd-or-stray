// What your farm earns as you rise through the ranks (daily/ranks.js), drawn
// here pixel by pixel like the rest of the countryside: a sheepdog, a thatched
// cottage, shamrocks, a high cross, a rainbow, and golden wool for one lucky ram.
import { canvas, flipped, sprite } from './pixels'

const K = '#2a1d3a'

// ---- the sheepdog: a border collie, facing right
const COAT = { k: K, b: '#3a3346', h: '#5d5470', w: '#fff6d8', e: '#d8ccb0', r: '#e84a2e', y: '#ffd23a' }
const DOG_TOP = [
  '..................kk.kk.',
  '.................kbkkbk.',
  '................kbbbbbk.',
  '.kk.............kbbwkbkk',
  'kwwk............kbbwwwwk',
  'kwbbk...........kbbwwwkk',
  '.kbbk.kkkkkkkkkkkkwwwkk.',
  '..kbbkbbhhhbbbbbkrrrk...',
  '...kbbbbbbbbbbbbwwywk...',
  '....kbbbbbbbbbbwwwwwk...',
  '....kbbbbbbbbbbwwwwk....',
  '....kbbbwwwwbbbbwwwk....',
]
const LEGS = {
  stand: ['....kbbkkkkkkbbkwwk.....', '....kbbk....kbbkwwk.....', '....kwwk....kwwkwwk.....', '....kkkk....kkkkkkk.....'],
  walk1: ['....kbbkkkkkkbbkwwkk....', '...kbbkbk...kbbkkwwk....', '..kwwkkwwk.kwwk.kwwk....', '..kkk..kkk.kkk...kkk....'],
  walk2: ['....kbbbkkkkkkbbwwk.....', '.....kbbbk...kbwwk......', '.....kwwwk...kwwwk......', '.....kkkkk...kkkkk......'],
}
const DOG_SIT = [
  '..........kk.kk.',
  '.........kbkkbk.',
  '........kbbbbbk.',
  '........kbbwkbkk',
  '........kbbwwwwk',
  '........kbbwwwkk',
  '.......kkkwwwkk.',
  '......kbbkrrrk..',
  '.....kbbbbwywk..',
  '....kbbhbbwwwk..',
  '...kbbhbbbwwwk..',
  '..kbbbbbbbwwk...',
  '.kkbbbbbbbbwk...',
  'kwwkbbbbbkbwk...',
  'kwwkbbbbkkwwk...',
  '.kkkkkkkkkkkk...',
]
const both = (right) => ({ 1: right, [-1]: flipped(right) })

// ---- a thatched cottage: whitewashed walls, a half door in red, turf smoke
function cottage() {
  const w = 46
  const h = 32
  const c = canvas(w, h)
  const g = c.getContext('2d')
  const box = (colour, x, y, bw, bh) => {
    g.fillStyle = colour
    g.fillRect(x, y, bw, bh)
  }
  // chimney
  box(K, 33, 1, 8, 9)
  box('#c9c2b0', 34, 2, 6, 8)
  box('#8d86a0', 38, 2, 2, 8)
  box(K, 32, 0, 10, 2)
  // the thatch: rows of straw, wider towards the eaves
  for (let y = 0; y < 13; y++) {
    const inset = Math.max(0, 7 - Math.floor(y * 0.6))
    box(K, inset, 5 + y, w - inset * 2, 1)
    if (y > 0 && y < 12) box(y < 3 ? '#e8b84a' : y > 9 ? '#a8742a' : '#d99a34', inset + 1, 5 + y, w - inset * 2 - 2, 1)
    if (y > 2 && y < 11) for (let x = inset + 2 + ((y * 5) % 7); x < w - inset - 2; x += 7) box('#a8742a', x, 5 + y, 1, 2)
  }
  for (let x = 6; x < w - 6; x += 4) box('#a8742a', x, 7, 2, 1)
  // walls
  box(K, 2, 18, w - 4, 14)
  box('#fff6d8', 3, 18, w - 6, 13)
  box('#d8ccb0', 3, 18, w - 6, 1)
  box('#c9c2b0', 3, 28, w - 6, 3)
  // the door, its top half open to the firelight
  box(K, 19, 19, 9, 12)
  box('#ffb040', 20, 20, 7, 4)
  box('#ffd23a', 22, 21, 3, 3)
  box('#d0301a', 20, 25, 7, 6)
  box('#e84a2e', 20, 25, 7, 1)
  box('#ffd23a', 25, 27, 1, 1)
  // two windows with green sills
  for (const x of [7, 32]) {
    box(K, x, 20, 8, 7)
    box('#8fd0f0', x + 1, 21, 6, 5)
    box(K, x + 4, 21, 1, 5)
    box(K, x + 1, 23, 6, 1)
    box('#2f8a3a', x - 1, 26, 10, 2)
    for (let i = 0; i < 4; i++) box(i % 2 ? '#ffd23a' : '#e84a2e', x + i * 2 + 1, 25, 1, 1)
  }
  return c
}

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
  const dog = (legs) => both(sprite([...DOG_TOP, ...legs], COAT))
  return {
    dog: { stand: dog(LEGS.stand), walk: [dog(LEGS.walk1), dog(LEGS.stand), dog(LEGS.walk2), dog(LEGS.stand)], sit: both(sprite(DOG_SIT, COAT)) },
    cottage: cottage(),
    cross: CROSS,
    shamrocks: SHAMROCKS,
  }
}
