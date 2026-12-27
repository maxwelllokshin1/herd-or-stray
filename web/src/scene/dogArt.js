// Your sheepdog, drawn to match the wolf and the sheep (assets/sprites): the
// same 32-pixel size, flat greys and colours, and a solid black line round every
// part. It's put together from parts (tail, legs, body, neckwear, head), so
// every look you can pick in the kennel (daily/Kennel.jsx) is the same dog in
// another coat.
//
// The letters: a coat, A its light, d its shade, s patches, f face, F the ears'
// folds, t the cheeks and shins, w white fur, W its shade, b the blaze, p the
// tail's tip, i inside the ears, o and e the eye (its white and its colour),
// n nose, r tongue, c collar, C its light, q its shade, y its tag, k black.
import { canvas, flipped, outlined, sprite } from './pixels'

const BLACK = { a: '#4a4a4a', A: '#6e6e6e', d: '#2e2e2e' }
const WHITE = { w: '#ececec', W: '#a8a8a6' }
const TAN = '#c98442'
/** The coats: the letters above, the rest filled in by inkFor(). */
export const COATS = {
  classic: { name: 'Black & white', ink: BLACK },
  tricolour: { name: 'Tricolour', ink: { ...BLACK, t: TAN } },
  merle: { name: 'Blue merle', ink: { a: '#8f9bb0', A: '#b9c3d4', d: '#626d82', s: '#4a4a4a', f: '#626d82', F: '#4a4a4a', t: TAN } },
  red: { name: 'Red & white', ink: { a: '#9a4a24', A: '#c06a3a', d: '#6a2e14' } },
  redmerle: { name: 'Red merle', ink: { a: '#cf9a74', A: '#e8bf9f', d: '#9c6a4a', s: '#8a4526', f: '#9a4a24', F: '#6a2e14', t: '#e0a860' } },
  sable: { name: 'Sable', ink: { a: '#cf8a3c', A: '#eab060', d: '#935a22', s: '#7a4a1e' } },
  heeler: { name: 'Black & tan', ink: { ...BLACK, t: TAN, w: TAN, W: '#8f5a28', b: '#4a4a4a', p: '#4a4a4a' } },
  grey: { name: 'Old grey', ink: { a: '#949494', A: '#b4b4b4', d: '#5a5a5a' } },
  cream: { name: 'Cream', ink: { a: '#e6cd9c', A: '#f6e6c0', d: '#b8985f', s: '#d2b078' } },
}
export const EARS = { tipped: 'Tipped', pricked: 'Pricked', floppy: 'Floppy' }
export const EYES = { amber: '#ffb43a', brown: '#b0602a', blue: '#7fd0ff' }
export const NECKS = { collar: 'Collar', bandana: 'Bandana', none: 'Nothing' }
export const COLOURS = { red: ['#e8402e', '#ff8a6a'], green: ['#2f9a3e', '#7fe05a'], blue: ['#2f6fd0', '#7fb8ff'], purple: ['#8a4dbf', '#c79af0'], orange: ['#f08a1e', '#ffc861'], pink: ['#ee6aa8', '#ffb3d6'] }

const DARK = { red: '#a3241a', green: '#1c6a2c', blue: '#1e4796', purple: '#5c2f86', orange: '#b45f0e', pink: '#b8437c' }

const inkFor = ({ coat, eyes, colour }) => {
  const c = { ...WHITE, ...COATS[coat].ink }
  const [col, light] = COLOURS[colour]
  return { s: c.a, f: c.a, F: c.d, t: c.a, b: c.w, p: c.w, i: '#c98a8a', o: '#ffffff', e: EYES[eyes], n: '#000000', r: '#e0607a', q: DARK[colour], c: col, C: light, y: '#ecc83b', k: '#000000', ...c }
}

// ---- the parts (without their outlines: compose() draws those)
//
// As lean as the wolf: a body five pixels deep, legs one pixel thick, a small
// head with a long nose. And as few frames: two to walk, two to run.

const TORSO = [
  '............Aaawww',
  '...........Aaaawww',
  '.AAAAAAAAAAaaaawww',
  'AaaasssaaaaaaaaWww',
  'aaaaassaaassaaaWWw',
  'aaaaaadddaassaaWW.',
  'aaaad....dddaaaW..',
]
// the near legs, under the body
const LEGS = {
  stand: ['daaa........aaa...', '.daa........aa....', '.aa.........t.....', 'a...........t.....', 'w...........w.....', 'w...........w.....', 'ww..........ww....'],
  stepA: ['daaa........aaa...', 'daa..........aa...', 'aa............t...', 'a..............t..', 'w..............w..', 'w...............w.', 'ww..............ww'],
  stepB: ['daaa........aaa...', '.daaa......aa.....', '...a.......t......', '...a......t.......', '...w......w.......', '...w.....w........', '...ww....ww.......'],
}
// the far ones, in the shade
const FAR = {
  stand: ['d', 'd', 'd', 'W', 'W', 'WW'],
  fore: ['d...', '.d..', '.d..', '..W.', '..WW'],
  back: ['..d', '.d.', '.d.', 'W..', 'WW.'],
}
// running: stretched right out, then all four gathered under
const REACH = ['..aaa..............aaa...', '.aa..................aaa.', 'ww.....................ww']
const REACH_FAR = ['dd..........dd', 'WW..........WW']
const GATHER = ['aaa........aaa', '.aaa......aaa.', '...ww....ww...']
const SIT = [
  '......Aaaawww',
  '......Aaaawww',
  '......Aaaawww',
  '.....Aaaaawww',
  '.....Aaaaawww',
  '....Aaaaaawww',
  '..AAaasaaawww',
  '.AaaassaaawwW',
  '.Aaaasaaaa.ww',
  'Aaaaaaaaad.ww',
  'aaaattaaad.ww',
  'aaattttaad.ww',
  'daaattaadd.ww',
  '.dwwwwwwd..www',
]
const LIE = [
  '............Aaawww....',
  '..AAAAAAAAAAaaawww....',
  'AAaassaaasaaaaawww....',
  'aaaaasaaaassaaaWww....',
  'aaattaaddddddaaa......',
  'ddwwwwd......wwwwwwwww',
]
const TAIL = {
  low: ['....aa', '...aa.', '..aa..', '..aa..', '.paa..', '.pp...', 'pp....'],
  high: ['.pp...', 'pp....', 'pa....', '.aa...', '..aaa.', '....aa'],
  back: ['pp......', 'pppaaa..', '...aaaaa'],
  curl: ['.pp.', 'ppp.', 'paa.', '.aaa', '..aa'],
  flat: ['pp.....', '.ppaaaa', '...aaaa'],
}
const FACE = [
  '.ffffbff...',
  'ffoefboef..',
  'ffffbbwwwwn',
  '.ttwwwwwwww',
  '..wwwkkkk..',
  '...ww.rr...',
]
// slim ones, like the wolf's: up, up with the tips folded over, or hanging
const EAR = {
  tipped: ['..f....f...', '.ffF..ffF..', '.ff...ff...'],
  pricked: ['.f....f....', '.fi...fi...', '.ffi..ffi..'],
  floppy: ['..fffff....'],
}
const FLOP = ['.FF', 'FFF', 'FF.', 'FF.']
const FLOP_FAR = ['FF', '.F']
// Round the neck: the back end rides up and it dips to the throat, as it would
// on something round. A bandana is knotted behind, and drapes over the chest.
const NECK = {
  collar: [['c.....', 'cCcccc', '.qqqqq'], ['yy', 'yy']],
  bandana: [['c.....c', 'cCccccc', 'ccccCcq', 'qcCcccq', '.qccCq.', '..qcq..', '...q...'], ['.cc', 'cq.', '.c.']],
}

const pad = (rows) => {
  const wide = Math.max(...rows.map((r) => r.length))
  return ['', ...rows, ''].map((r) => `.${r.padEnd(wide, '.')}.`)
}
/** The parts, back to front ([rows, x, y, bare]), each with a black line round it (unless it's `bare`). */
function compose(w, h, ink, parts) {
  const c = canvas(w, h)
  const g = c.getContext('2d')
  for (const [rows, x, y, bare] of parts.filter(Boolean)) {
    if (!rows) continue // (nothing round its neck, say)
    const part = sprite(pad(rows), ink)
    g.drawImage(bare ? part : outlined(part), x - 1, y - 1)
  }
  return c
}

/** The head and what's round the neck: (x, y) is the top left of the face. */
const headAt = (look, x, y) => [
  look.neck === 'collar' && [NECK.collar[1], x + 2, y + 10],
  look.neck === 'collar' && [NECK.collar[0], x - 1, y + 7, true],
  look.neck === 'bandana' && [NECK.bandana[1], x - 4, y + 7],
  look.neck === 'bandana' && [NECK.bandana[0], x - 1, y + 7],
  [look.ears === 'floppy' && FLOP_FAR, x + 7, y],
  [[...EAR[look.ears], ...FACE], x, y - EAR[look.ears].length],
  [look.ears === 'floppy' && FLOP, x - 1, y],
]

const W = 33
const H = 25

/**
 * Every pose of a dog that looks like `look` ({ coat, ears, eyes, neck, colour }):
 * { stand, wag, sit, lie, walk: [2], run: [2] }, each { 1: facing right, [-1]: left }.
 */
export function drawDog(look) {
  const ink = inkFor(look)
  const both = (right) => ({ 1: right, [-1]: flipped(right) })
  // the near legs, and where the far ones are
  const onLegs = (legs, far, tail = 'low') =>
    both(
      compose(W, H, ink, [
        [TAIL[tail], tail === 'low' ? 2 : 3, tail === 'low' ? 12 : 7],
        ...far.map(([rows, x, y]) => [rows, x, y]),
        [[...TORSO, ...LEGS[legs]], 7, 10],
        tail === 'low' && [['a', 'a'], 6, 13, true], // (no line where the tail joins on)
        ...headAt(look, 20, 4),
      ]),
    )
  const running = (legs, x, far, up) =>
    both(
      compose(W, H, ink, [
        [TAIL.back, 1, 12 - up],
        ...far,
        [TORSO, 7, 12 - up],
        [legs, x, 19 - up],
        [['aa..........aa'], x === 4 ? 8 : 7, 18 - up, true], // (no line where the legs join on)
        ...headAt(look, 20, 6 - up),
      ]),
    )
  const stand = [[FAR.stand, 10, 17], [FAR.stand, 17, 17]]
  return {
    stand: onLegs('stand', stand),
    wag: onLegs('stand', stand, 'high'),
    walk: [onLegs('stepA', [[FAR.fore, 10, 18], [FAR.back, 16, 18]]), onLegs('stepB', [[FAR.back, 6, 18], [FAR.fore, 20, 18]])],
    run: [running(REACH, 4, [[REACH_FAR, 10, 18]], 0), running(GATHER, 9, [], 1)],
    sit: both(compose(27, 25, ink, [[TAIL.curl, 3, 18], [SIT, 6, 10], ...headAt(look, 14, 4)])),
    lie: both(compose(33, 17, ink, [[TAIL.flat, 1, 13], [LIE, 7, 10], ...headAt(look, 20, 4)])),
  }
}
