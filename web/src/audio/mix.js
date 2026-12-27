// Makes the music sound finished: each track goes through its own set of knobs
// on the way out (the files themselves are never touched).
//
//   low cut > bass > mud > presence > air > glue > level
//                \--> sparkle  (new overtones, for a track with no top end)
//                \--> width    (opens a middle-of-your-head track up to both ears)
//                \--> hall     (a little space round it)
//
// The numbers come from measuring the files: all three are dull above 6 kHz,
// party has almost nothing above 1 kHz, main is heavy underneath, and main and
// party are close to mono. Bass, mud, presence and air are in dB.
import { echoOf } from './engine'

const MIX = {
  main: { bass: -2, mud: -1.5, presence: 3, air: 7, sparkle: 0.1, width: 0.3, hall: 0.12, level: 0.85 },
  daily: { bass: 2, mud: -1, presence: 1, air: 7, sparkle: 0.08, width: 0.15, hall: 0.1, level: 0.77 },
  party: { bass: 5, mud: -3, presence: 9, air: 8, sparkle: 1.2, width: 0.35, hall: 0.12, level: 1 },
}

const curve = new Float32Array(1025).map((_, i) => Math.tanh(((i - 512) / 512) * 3) + 0.12 * ((i - 512) / 512) ** 2)

/** Puts a track's knobs between it and `to`; returns where to plug it in. */
export function mixFor(c, name, to) {
  const m = MIX[name]
  const make = (kind, set) => Object.assign(c[`create${kind}`](), set)
  const gain = (value) => {
    const g = c.createGain()
    g.gain.value = value
    return g
  }
  const filter = (type, hz, { q = 0.7, db = 0 } = {}) => {
    const f = make('BiquadFilter', { type })
    f.frequency.value = hz
    f.Q.value = q
    f.gain.value = db
    return f
  }
  const chain = (...nodes) => nodes.reduce((a, b) => (a.connect(b), b))

  const into = filter('highpass', 32)
  const eq = filter('highshelf', 5200, { db: m.air })
  chain(into, filter('lowshelf', 110, { db: m.bass }), filter('peaking', 290, { q: 0.9, db: m.mud }), filter('peaking', 2400, { q: 0.6, db: m.presence }), eq)

  const glue = c.createDynamicsCompressor()
  glue.threshold.value = -22
  glue.knee.value = 14
  glue.ratio.value = 2.2
  glue.attack.value = 0.02
  glue.release.value = 0.22
  eq.connect(glue)

  // pushed hard, the middle of the sound grows overtones: keep only those
  const push = gain(4)
  const warm = make('WaveShaper', { curve, oversample: '2x' })
  chain(into, filter('highpass', 500), push, warm, filter('highpass', 1800), filter('lowpass', 9000), gain(m.sparkle * 0.25), glue)

  // the middle, a moment late, added to one ear and taken from the other (so
  // it cancels itself out on a phone's one speaker, and nothing is lost)
  const mono = gain(1)
  mono.channelCount = 1
  mono.channelCountMode = 'explicit'
  const late = c.createDelay(0.05)
  late.delayTime.value = 0.013
  const side = gain(m.width)
  const ears = c.createChannelMerger(2)
  chain(eq, mono, filter('highpass', 280), late, side)
  side.connect(ears, 0, 0)
  side.connect(gain(-1)).connect(ears, 0, 1)
  ears.connect(glue)

  const hall = make('Convolver', { buffer: echoOf(c, 1.5) })
  chain(eq, filter('highpass', 350), hall, gain(m.hall), glue)

  chain(glue, gain(m.level), to)
  return into
}
