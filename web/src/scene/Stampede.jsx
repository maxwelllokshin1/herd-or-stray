// The way to your farm and back: a whole flock thunders across the screen with
// Shep at its heels, and the other place is there behind it. The sheep are the
// game's own: some of yours in among them, or (until you've a few) some you could win.
import { useEffect, useRef } from 'react'
import { createPixelLayer, fixedLoop } from '../effects/pixelCanvas'
import * as sfx from '../audio/sfx'
import { createFarm } from './farm'
import { dogArt } from './dogStore'
import { FEET, frameOf, loadFlockArt } from './flockArt'
import { SHEEP_COLORS } from '../friends/puffs'
import { hash } from './pixels'

const ROW = 14 // from one row of sheep down to the next
const EACH = 19 // from one sheep along to the next
const WOOL = '#8a8a8a' // what shows between them, if anything does

/** `dir`: 1 runs to the right, -1 to the left. `colors`: the sheep you've won. `onCover`: change the screen now. `onEnd`: they've gone. */
export default function Stampede({ dir = 1, colors = [], onCover, onEnd }) {
  const tell = useRef({ onCover, onEnd, colors })
  useEffect(() => {
    const layer = createPixelLayer({ zIndex: 900 })
    const { canvas, ctx } = layer
    canvas.parentElement.style.pointerEvents = 'auto' // no clicks until they're past
    const farm = createFarm({ rand: Math.random })
    const dog = dogArt().run
    const mine = tell.current.colors
    const W = canvas.width
    const speed = Math.max(3.4, W / 40)
    const long = W + 130 // how long the flock is: it covers the whole screen for a moment
    let art = null
    let time = 0
    let covered = false
    let dust = []
    let gone = false

    const who = (row, i) => {
      const r = hash(row, i, 31)
      if (r < 0.1) return { breed: 'ram' }
      const pick = mine.length > 2 ? mine : Object.keys(SHEEP_COLORS)
      return { breed: 'sheep', color: r > 0.5 ? pick[Math.floor(hash(row, i, 32) * pick.length)] : null }
    }
    const lead = () => -30 + time * speed

    const draw = () => {
      const H = canvas.height
      ctx.clearRect(0, 0, W, H)
      if (!art) return true
      ctx.save()
      if (dir < 0) {
        ctx.translate(W, 0)
        ctx.scale(-1, 1)
      }
      const front = lead()
      const back = front - long
      ctx.fillStyle = WOOL
      ctx.fillRect(Math.round(back + 34), 0, Math.round(long - 62), H)
      for (const d of dust) {
        ctx.globalAlpha = 0.85 * (1 - d.age / 24)
        ctx.fillStyle = '#f0e4b8'
        const size = 3 + Math.floor(d.age / 5)
        ctx.fillRect(Math.round(d.x), Math.round(d.y - d.age / 3), size, size)
      }
      ctx.globalAlpha = 1
      const rows = Math.ceil((H + 30) / ROW)
      const many = Math.ceil(long / EACH)
      for (let row = 0; row < rows; row++) {
        // a ragged front and back: some run ahead of the others
        const ahead = Math.round((hash(row, 1, 33) - 0.5) * 26)
        for (let i = 0; i < many; i++) {
          const x = Math.round(front - 24 + ahead * (i === 0 || i === many - 1 ? 1 : 0.4) - i * EACH - (row % 2) * 9)
          if (x < -34 || x > W + 4) continue
          const s = who(row, i)
          const phase = Math.floor(hash(row, i, 34) * 60)
          const hop = Math.round(Math.abs(Math.sin((time + phase) / 4.5)) * 4)
          ctx.drawImage(frameOf(farm.artFor(art, s), s.breed, 1, 'walking', time * 2, phase), x, row * ROW + 20 - FEET - hop)
        }
      }
      // Shep, driving them on
      const y = Math.round(H * 0.62)
      const x = Math.round(back - 30)
      ctx.drawImage(dog[Math.floor(time / 7) % 2][1], x, y - Math.round(Math.abs(Math.sin(time / 5)) * 3))
      ctx.restore()
      return true
    }

    const update = () => {
      if (!art) return
      time++
      const back = lead() - long
      for (const d of dust) d.age++
      dust = dust.filter((d) => d.age < 24)
      for (const x of [back + 10, back - 26]) if (x > -20 && x < W + 20) dust.push({ x: x + Math.random() * 14, y: canvas.height * (x < back ? 0.72 : Math.random()), age: 0 })
      if (time % 10 === 1 && time < 60) sfx.baa({ pan: lead() / W - 0.6, level: 0.26 })
      if (!covered && lead() > W + 48) {
        covered = true
        tell.current.onCover()
        sfx.woof()
      }
      if (back > W + 40) {
        art = null
        tell.current.onEnd()
      }
    }
    loadFlockArt()
      .then((loaded) => {
        if (!gone) art = loaded
      })
      .catch(() => {
        // no sheep to run: just go
        tell.current.onCover()
        tell.current.onEnd()
      })
    const stop = fixedLoop(update, draw)
    return () => {
      gone = true
      stop()
      layer.destroy()
    }
  }, [dir])
  return null
}
