// Friends mode's backdrop: the meadow seen from very high in the sky, with
// everyone's sheep as little cloud puffs.
//
//   lobby, answering   the sheep behave just like the main game's flock
//                      (scene/flockArt.js): idle, then a short walk somewhere
//                      nearby or a sniff, a sniff turns into eating, then idle
//                      again, at the main game's pace; turning round now and
//                      then, and walking back if one strays from the others
//   survival round     the ones in danger stand in spotlights; then the wolf
//                      runs in and drags off the ones it caught. They pop
//                      back in somewhere random next round.
//   Herd / Stray       the meadow flips between day (Herd) and night (Stray)
//   reveal             the puffs run across the meadow and clump into groups
//                      by answer: flocks for matching answers, and a lone
//                      wolf in a spotlight for each answer nobody else gave.
//                      Answers that are alike stand close together, ones
//                      that are far apart stand far apart (answerMap)
//   leaderboard        they line up in order of score, the leader in front
//
// Purely decorative (the cards on top say the same things in words).
import { useEffect, useMemo, useRef, useState } from 'react'
import { paintField } from './fieldArt'
import { hash } from '../scene/pixels'
import Puff from './Puff'
import { useFriendsArt } from './art'
import { sheetStyle, useSprites } from './sprites'
import { nextMood } from '../scene/flockArt'
import Sticker from '../daily/Sticker'
import './SkyView.css'

const ART_PX = 3 // screen pixels per art pixel

// How alike two answers are, 0 to 1: their letters (pairs of letters in
// common, so "Butter" and "Peanut butter" are close) and how common each is
// worldwide (two rare answers are closer than a rare and a common one).
const pairsOf = (text) => {
  const t = ` ${text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `
  const out = new Map()
  for (let i = 0; i < t.length - 1; i++) out.set(t.slice(i, i + 2), (out.get(t.slice(i, i + 2)) ?? 0) + 1)
  return out
}
function lettersAlike(a, b) {
  const pa = pairsOf(a)
  const pb = pairsOf(b)
  let both = 0
  let all = 0
  for (const [k, n] of pa) {
    both += Math.min(n, pb.get(k) ?? 0)
    all += n
  }
  for (const n of pb.values()) all += n
  return all ? (2 * both) / all : 0
}
// worldwide share as 0 (never said) to 1 (everyone said it), on a log scale
const commonness = (share) => Math.max(0, Math.min(1, (Math.log10((share ?? 0) + 1e-4) + 4) / 4))

/**
 * Where each group of a reveal stands, in screen pixels, inside the box. Each
 * pair of groups is pushed toward a distance that grows the less alike their
 * answers are (and a lone wolf keeps a bit more to itself), then the whole
 * map is stretched to fill the box and nudged apart so no two overlap.
 */
function answerMap(groups, box, radius) {
  const n = groups.length
  if (!n) return []
  if (n === 1) return [{ x: (box.x0 + box.x1) / 2, y: (box.y0 + box.y1) / 2 }]
  const facts = groups.map((g) => ({ c: commonness(g.share), wolf: g.wolf, name: g.name }))
  const want = (i, j) => {
    const a = facts[i]
    const b = facts[j]
    return 0.15 + 0.5 * Math.abs(a.c - b.c) + 0.35 * (1 - lettersAlike(a.name, b.name)) + (a.wolf || b.wolf ? 0.15 : 0)
  }
  // start from a spot of their own (the same every time for the same answers)
  const seed = (key) => [...key].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 100003, 7)
  const pts = groups.map((g, i) => [hash(seed(g.key), i, 11), hash(seed(g.key), i, 13)])
  for (let step = 0; step < 240; step++) {
    const pull = 0.12 * (1 - step / 260)
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const dx = pts[j][0] - pts[i][0]
        const dy = pts[j][1] - pts[i][1]
        const d = Math.hypot(dx, dy) || 1e-3
        const move = ((d - want(i, j)) / d) * pull * 0.5
        pts[i][0] += dx * move
        pts[i][1] += dy * move
        pts[j][0] -= dx * move
        pts[j][1] -= dy * move
      }
    }
  }
  // stretch to fill the box (keeping its shape roughly: the box is wide)
  const xs = pts.map((p) => p[0])
  const ys = pts.map((p) => p[1])
  const span = (v) => Math.max(1e-3, Math.max(...v) - Math.min(...v))
  const [mx, my] = [Math.min(...xs), Math.min(...ys)]
  const out = pts.map(([x, y], i) => ({
    x: box.x0 + radius[i] + ((x - mx) / span(xs)) * (box.x1 - box.x0 - 2 * radius[i]),
    y: box.y0 + radius[i] * 0.6 + ((y - my) / span(ys)) * (box.y1 - box.y0 - 1.2 * radius[i]),
  }))
  // nudge apart any that overlap, staying in the box
  const flat = box.y1 - box.y0 < 120
  for (let step = 0; step < 80; step++) {
    let moved = false
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const dx = out[j].x - out[i].x
        const dy = (out[j].y - out[i].y) * 2.2 // labels sit above: keep more room up and down
        const d = Math.hypot(dx, dy) || 1e-3
        const need = radius[i] + radius[j] + 34
        if (d >= need) continue
        if (flat) {
          // no room up and down (a phone): step apart sideways
          const side = ((need - d) / 2) * (Math.sign(dx) || 1)
          out[i].x -= side
          out[j].x += side
        } else {
          const push = (need - d) / d / 2
          out[i].x -= dx * push
          out[j].x += dx * push
          out[i].y -= (dy / 2.2) * push
          out[j].y += (dy / 2.2) * push
        }
        moved = true
      }
    }
    for (const p of out) {
      p.x = Math.max(box.x0, Math.min(box.x1, p.x))
      p.y = Math.max(box.y0, Math.min(box.y1, p.y))
    }
    if (!moved) break
  }
  return out
}

// members of a flock packed around its middle (a sunflower spiral)
const spiral = (k, gap) => (k ? [Math.cos(k * 2.4) * gap * Math.sqrt(k), Math.sin(k * 2.4) * gap * Math.sqrt(k) * 0.75] : [0, 0])

/** Where every puff goes, and the labels and spotlights, for the barn as it is. */
function layout(barn, wander, size) {
  const spots = {}
  const marks = []
  const players = barn.players
  const result = barn.result
  const narrow = size.w < 640
  const gap = narrow ? 13 : 17
  const lights = []
  const sv = barn.survival
  if (sv && ['danger', 'survive', 'fate'].includes(barn.phase)) {
    // the ones in danger in a row of spotlights, above the card
    const n = sv.seats.length
    const width = Math.min(narrow ? 22 : 12, 76 / Math.max(1, n))
    // (while they answer, the question card is at the top: they stand below it)
    const y = barn.phase === 'survive' ? (narrow ? 80 : 78) : narrow ? 18 : 20
    // everyone else steps back to watch, in a line lower down
    if (barn.phase !== 'survive') {
      const watching = players.filter((p) => !sv.seats.includes(p.seat))
      const step = Math.min(narrow ? 13 : 7, 84 / Math.max(1, watching.length))
      watching.forEach((p, i) => {
        spots[p.seat] = { x: 50 + (i - (watching.length - 1) / 2) * step, y: y + (narrow ? 12 : 13), dx: 0, dy: 0, mode: 'watch', delay: i * 80 }
      })
    }
    const fate = Object.fromEntries((sv.result ?? []).map((r) => [r.seat, r]))
    sv.seats.forEach((seat, i) => {
      const x = 50 + (i - (n - 1) / 2) * width
      const r = fate[seat]
      if (barn.phase === 'fate' && r && !r.safe) {
        // the wolf runs in from the nearer side and drags it off that way
        const side = x < 50 ? 'left' : 'right'
        spots[seat] = { x: side === 'left' ? -14 : 114, y, dx: 0, dy: 0, mode: 'taken', side, delay: 1400 + i * 300, ms: 2600, upFirst: true }
      } else {
        spots[seat] = { x, y, dx: 0, dy: 0, mode: r?.safe ? 'safe' : 'danger', delay: i * 120 }
        lights.push({ key: seat, x, y })
      }
    })
  } else if (result && barn.phase === 'reveal') {
    // between the top bar and the card (which sits low during the reveal)
    // (kept in from the sides so the answer's name above a group fits too)
    const box = { x0: size.w * (narrow ? 0.16 : 0.1), x1: size.w * (narrow ? 0.84 : 0.9), y0: size.h * 0.21, y1: size.h * (narrow ? 0.31 : 0.36) }
    const radius = result.groups.map((g) => gap * Math.sqrt(g.seats.length - 1) + (narrow ? 18 : 24))
    const where = answerMap(result.groups, box, radius)
    const pct = (p) => ({ x: (p.x / size.w) * 100, y: (p.y / size.h) * 100 })
    result.groups.forEach((g, i) => {
      const { x, y } = pct(where[i])
      g.seats.forEach((seat, k) => {
        const [dx, dy] = spiral(k, gap)
        spots[seat] = { x, y, dx, dy, mode: g.wolf ? 'wolf' : 'flock', delay: k * 120 + i * 150 }
      })
      marks.push({ key: g.key, x, y, name: g.name, count: g.seats.length, wolf: g.wolf, lift: g.wolf ? 34 : 30 + gap * Math.sqrt(g.seats.length - 1) * 0.8 })
    })
    const below = (box.y1 / size.h) * 100 + (narrow ? 6 : 5)
    result.asleep.forEach((seat, i) => {
      spots[seat] = { x: 6 + i * (narrow ? 11 : 6), y: below, dx: 0, dy: 0, mode: 'asleep', delay: 0 }
    })
  } else if (barn.phase === 'board' || barn.phase === 'end') {
    const ranked = [...players].sort((a, b) => b.score - a.score)
    const width = Math.min(narrow ? 13 : 7, 84 / Math.max(1, ranked.length))
    ranked.forEach((p, i) => {
      // the end's card is tall: the line of sheep stands higher up
      const y = barn.phase === 'end' ? (narrow ? 19 : 18) : narrow ? 20 : 26
      spots[p.seat] = { x: 50 + (i - (ranked.length - 1) / 2) * width, y, dx: 0, dy: i === 0 ? -14 : 0, mode: i === 0 ? 'leader' : 'board', delay: i * 90 }
    })
  }
  // everyone else wanders the meadow
  for (const p of players) {
    if (spots[p.seat]) continue
    const w = wander[p.seat] ?? { ...homeOf(p.seat), ms: 0 }
    spots[p.seat] = { x: w.x, y: w.y, dx: 0, dy: 0, mode: 'graze', delay: 0, ms: w.ms, mood: w.mood, pop: w.pop }
  }
  // which way each one faces: the way it last walked
  for (const p of players) spots[p.seat].facing = wander[p.seat]?.facing ?? 1
  return { spots, marks, lights }
}

// the meadow a wandering puff may go about in, as % of the screen
const ROAM = { x0: 6, x1: 94, y0: 12, y1: 92 }
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
const homeOf = (seat) => ({ x: 8 + hash(seat.charCodeAt(0), seat.charCodeAt(1), 3) * 84, y: 12 + hash(seat.charCodeAt(2), seat.charCodeAt(3), 4) * 76 })
const STEP_MS = 1000 / 60 // the main game counts in steps of 1/60 s
const WALK_PX_S = 30 // how fast a sheep walks, in screen pixels a second
const STRAY_PCT = 24 // further than this from the others: it walks back

/** A spot a short walk away: on the way it's facing more often than not. */
function spotNear(at, flock) {
  if (flock && Math.hypot(flock.x - at.x, flock.y - at.y) > STRAY_PCT) {
    // too far from the flock: back toward it
    return { x: clamp(flock.x + (Math.random() - 0.5) * 12, ROAM.x0, ROAM.x1), y: clamp(flock.y + (Math.random() - 0.5) * 10, ROAM.y0, ROAM.y1) }
  }
  const ahead = Math.random() < 0.7 ? at.facing ?? 1 : -(at.facing ?? 1)
  return {
    x: clamp(at.x + ahead * (2 + Math.random() * 6), ROAM.x0, ROAM.x1),
    y: clamp(at.y + (Math.random() - 0.5) * 6, ROAM.y0, ROAM.y1),
  }
}

/**
 * What a sheep does next, as in the main game: idle -> walking or sniff,
 * walking -> idle (once it's there), sniff -> eating, eating -> idle. A sheep
 * that has strayed from the others walks back first.
 */
function nextDoing(at, flock) {
  const far = flock && Math.hypot(flock.x - at.x, flock.y - at.y) > STRAY_PCT
  const { mood, steps } = far ? { mood: 'walking', steps: 0 } : nextMood(at.mood ?? 'idle', Math.random)
  if (mood === 'walking') {
    const to = spotNear(at, flock)
    const px = Math.hypot(((to.x - at.x) * window.innerWidth) / 100, ((to.y - at.y) * window.innerHeight) / 100)
    const ms = Math.max(400, Math.round((px / WALK_PX_S) * 1000))
    return { ...to, ms, mood, facing: to.x < at.x ? -1 : to.x > at.x ? 1 : (at.facing ?? 1), until: ms }
  }
  // standing about: half the time it turns round first
  const facing = mood === 'idle' && Math.random() < 0.5 ? -(at.facing ?? 1) : (at.facing ?? 1)
  return { x: at.x, y: at.y, ms: at.ms, mood, facing, until: Math.round(steps * STEP_MS) }
}

// your meadow as a CSS background: a tile at the game's pixel size, or one
// picture covering the screen
const background = (pic) => ({
  backgroundImage: `url(${pic.url})`,
  ...(pic.tile ? { backgroundSize: `${pic.w * ART_PX}px ${pic.h * ART_PX}px` } : { backgroundSize: 'cover', backgroundPosition: 'center' }),
})

function useSize() {
  const [size, setSize] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }))
  useEffect(() => {
    const on = () => setSize({ w: window.innerWidth, h: window.innerHeight })
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])
  return size
}

/**
 * The wolf from the daily, running: in from one side toward the sheep, then
 * (at `turnAt` ms) turning round to drag it back off that side.
 */
function Wolf({ side, turnAt }) {
  const run = useSprites()?.wolf.running
  if (!run) return <Sticker name="wolf" />
  return (
    <span className={`sky__wolf sky__wolf--${side}`} style={{ '--w': run.w, '--h': run.h, animationDelay: `${turnAt}ms` }}>
      <span className="sprite__sheet" style={sheetStyle(run, 400)} />
    </span>
  )
}

export default function SkyView({ barn }) {
  const ref = useRef(null)
  const size = useSize()
  const art = useFriendsArt() // your meadow, if you've drawn one (art.js)

  // paint the meadow for this screen size
  useEffect(() => {
    const draw = () => {
      const cnv = ref.current
      if (!cnv) return
      const W = Math.ceil(window.innerWidth / ART_PX)
      const H = Math.ceil(window.innerHeight / ART_PX)
      const art = paintField(W, H)
      cnv.width = W
      cnv.height = H
      cnv.getContext('2d').drawImage(art, 0, 0)
    }
    draw()
    let t
    const onResize = () => {
      clearTimeout(t)
      t = setTimeout(draw, 150)
    }
    window.addEventListener('resize', onResize)
    return () => {
      clearTimeout(t)
      window.removeEventListener('resize', onResize)
    }
  }, [])

  // wandering puffs: each one, at its own moments, ambles somewhere nearby.
  // While a puff is busy (in a flock, in line, in danger) it's left where it
  // stands, and wanders on from there afterwards; one the wolf took pops
  // back in somewhere random.
  const [wander, setWander] = useState({})
  const placed = useRef({}) // where each puff was last put, and why
  const seats = barn.players.map((p) => p.seat).join(',')
  useEffect(() => {
    const doneAt = {} // when each one's walk or mood ends
    const tick = () => {
      const t = performance.now()
      setWander((was) => {
        const next = {}
        let changed = false
        const list = seats.split(',').filter(Boolean)
        for (const seat of list) {
          const at = was[seat] ?? { ...homeOf(seat), ms: 0, mood: 'idle', facing: Math.random() < 0.5 ? 1 : -1 }
          const pl = placed.current[seat]
          if (pl && pl.mode !== 'graze') {
            if (pl.mode === 'taken') {
              next[seat] = at.pop ? at : { x: ROAM.x0 + Math.random() * (ROAM.x1 - ROAM.x0), y: ROAM.y0 + Math.random() * (ROAM.y1 - ROAM.y0), ms: 1, pop: true, mood: 'idle', facing: at.facing }
            } else {
              next[seat] = at.x === pl.x && at.y === pl.y && at.mood === 'idle' ? at : { x: pl.x, y: pl.y, ms: 0, mood: 'idle', facing: at.facing }
            }
            changed ||= next[seat] !== at
            doneAt[seat] = t + 1000 + Math.random() * 3000 // back to grazing: stands a moment first
            continue
          }
          if (!was[seat]) {
            // new here: stand a moment first (not everyone sets off at once)
            next[seat] = at
            doneAt[seat] = t + Math.random() * 4000
            changed = true
            continue
          }
          if (t < (doneAt[seat] ?? 0)) {
            next[seat] = at
            continue
          }
          const others = list.filter((s) => s !== seat && was[s])
          const flock = others.length ? { x: others.reduce((a, s) => a + was[s].x, 0) / others.length, y: others.reduce((a, s) => a + was[s].y, 0) / others.length } : null
          const { until, ...doing } = nextDoing(at, flock)
          next[seat] = doing
          doneAt[seat] = t + until
          changed = true
        }
        return changed || Object.keys(was).length !== Object.keys(next).length ? next : was
      })
    }
    const first = setTimeout(tick, 0)
    const id = setInterval(tick, 250)
    return () => {
      clearTimeout(first)
      clearInterval(id)
    }
  }, [seats])

  const { spots, marks, lights } = useMemo(() => layout(barn, wander, size), [barn, wander, size])
  useEffect(() => {
    for (const [seat, s] of Object.entries(spots)) placed.current[seat] = { x: s.x, y: s.y, mode: s.mode }
  }, [spots])
  const label = barn.round?.label
  const wolfVisit = ['danger', 'survive', 'fate'].includes(barn.phase)
  const night = wolfVisit || (label === 'stray' && barn.phase !== 'lobby' && barn.phase !== 'end')
  const leader = barn.phase === 'board' || barn.phase === 'end'

  // likes float up from the answer they were for
  const [floats, setFloats] = useState([])
  const before = useRef({})
  const reactions = barn.result?.reactions
  useEffect(() => {
    const now = reactions ?? {}
    const add = []
    for (const [key, r] of Object.entries(now)) {
      const was = before.current[key]?.sheep ?? 0
      const mark = marks.find((m) => m.key === key)
      for (let i = was; i < r.sheep; i++) {
        add.push({ id: `${key}-like-${Date.now()}-${i}`, sticker: 'sheep', x: mark?.x ?? 50, y: mark?.y ?? 30, dx: (Math.random() - 0.5) * 60 })
      }
    }
    before.current = now
    if (!add.length) return
    // (the timer that takes them away again is left to run: it only removes its own)
    const show = requestAnimationFrame(() => {
      setFloats((f) => [...f, ...add])
      setTimeout(() => setFloats((f) => f.filter((x) => !add.includes(x))), 1800)
    })
    return () => cancelAnimationFrame(show)
  }, [reactions, marks])

  return (
    <div className={`sky${night ? ' sky--night' : ''}${barn.phase === 'reveal' ? ' sky--reveal' : ''}${wolfVisit ? ' sky--wolf' : ''}`} aria-hidden="true">
      {art.meadow ? (
        <>
          <div className="sky__field sky__art" style={background(art.meadow)} />
          {art.night && <div className="sky__field sky__art sky__art--night" style={background(art.night)} />}
        </>
      ) : (
        <canvas ref={ref} className="sky__field" />
      )}
      <div className="sky__clouds">
        <span />
        <span />
        <span />
      </div>
      {!art.night && <div className="sky__night" />}
      {/* the meadow flips between day and night with a flash */}
      <div key={`${barn.round?.number}-${label}`} className="sky__flash" />
      {barn.phase === 'reveal' &&
        marks
          .filter((m) => m.wolf)
          .map((m) => <div key={`spot-${m.key}`} className="sky__spotlight" style={{ left: `${m.x}%`, top: `${m.y}%` }} />)}
      {lights.map((l) => (
        <div key={`danger-${l.key}`} className="sky__spotlight sky__spotlight--danger" style={{ left: `${l.x}%`, top: `${l.y}%` }} />
      ))}
      {barn.players.map((p) => {
        const s = spots[p.seat]
        return (
          <div
            key={p.seat}
            className={`sky__sheep sky__sheep--${s.mode}${p.seat === barn.you ? ' is-you' : ''}${p.answered ? ' is-in' : ''}${p.away ? ' is-away' : ''}${s.mood === 'walking' ? ' is-walking' : ''}${s.pop ? ' is-pop' : ''}`}
            style={{
              left: `calc(${s.x}% + ${s.dx}px)`,
              top: `calc(${s.y}% + ${s.dy}px)`,
              transitionDelay: `${s.delay}ms`,
              ...(s.ms && { transitionDuration: `${s.ms}ms` }),
              // caught: up into the spotlight row at once, then dragged sideways (left, top)
              ...(s.upFirst && { transitionDelay: `${s.delay}ms, 0ms`, transitionDuration: `${s.ms}ms, 600ms` }),
            }}
          >
            {s.mode === 'wolf' && <Sticker name="wolf" />}
            {s.mode === 'taken' && (
              <span className={`sky__catcher sky__catcher--${s.side}`} style={{ animationDelay: `${s.delay - 1400}ms` }}>
                <Wolf side={s.side} turnAt={s.delay} />
              </span>
            )}
            {s.mode === 'leader' && leader && <Sticker name="crown" />}
            <Puff color={p.color} action={s.mode === 'graze' ? (s.mood ?? 'idle') : 'idle'} facing={s.facing} />
            {s.mode === 'asleep' && <span className="sky__zzz">z</span>}
            <span className="sky__name">{p.seat === barn.you ? 'You' : p.name}</span>
          </div>
        )
      })}
      {barn.phase === 'reveal' &&
        marks.map((m, i) => (
          <p
            key={`mark-${m.key}`}
            className={`sky__mark${m.wolf ? ' sky__mark--wolf' : ''}`}
            style={{ left: `${m.x}%`, top: `calc(${m.y}% - ${m.lift}px)`, animationDelay: `${900 + i * 150}ms` }}
          >
            {m.name}
            {m.count > 1 && <small> ×{m.count}</small>}
          </p>
        ))}
      {floats.map((f) => (
        <span key={f.id} className="sky__float" style={{ left: `calc(${f.x}% + ${f.dx}px)`, top: `${f.y}%` }}>
          <Sticker name={f.sticker} />
        </span>
      ))}
    </div>
  )
}
