// The way in to a game with friends, and home again: a pair of barn doors
// slides shut across the screen, a sign drops down saying where you're off to
// (the flock on the green, or the cottage), and they open on the other place.
import { useEffect, useRef } from 'react'
import { PX, createPixelLayer, fixedLoop } from '../effects/pixelCanvas'
import * as sfx from '../audio/sfx'
import { SHEEP_COLORS } from '../friends/puffs'
import { createFarm } from './farm'
import { dogArt } from './dogStore'
import { FEET, frameOf, loadFlockArt } from './flockArt'
import { homeArt } from './homeArt'
import { BEAM, leaf } from './doorArt'
import { canvas } from './pixels'

// in steps of 1/60 s
const SHUT = 22
const SIGN_DOWN = 12
const READ = 34
const SIGN_UP = 9
const OPEN = 26

const SIGN_H = 74
/** The sign: a board on two ropes. `picture(g)` paints what's on it, on a strip of grass. */
function signboard(w, picture) {
  const h = SIGN_H
  const c = canvas(w, h)
  const g = c.getContext('2d')
  const box = (x, y, bw, bh, colour) => {
    g.fillStyle = colour
    g.fillRect(x, y, bw, bh)
  }
  box(0, 0, w, h, '#000000')
  box(1, 1, w - 2, h - 2, BEAM[1])
  box(1, 1, w - 2, 1, BEAM[0])
  box(1, h - 4, w - 2, 3, BEAM[2])
  box(4, 4, w - 8, h - 9, '#000000')
  box(5, 5, w - 10, h - 11, '#76c1fc')
  box(5, h - 22, w - 10, 16, '#4cbc2c')
  box(5, h - 22, w - 10, 1, '#a0f064')
  g.save()
  g.beginPath()
  g.rect(5, 5, w - 10, h - 11)
  g.clip()
  picture(g)
  g.restore()
  return c
}

const easeIn = (t) => t * t
const easeOut = (t) => 1 - (1 - t) ** 3

/** `to`: 'party' or 'home'. `onCover`: change the screen now. `onEnd`: the doors are open. */
export default function BarnDoors({ to, onCover, onEnd }) {
  const tell = useRef({ onCover, onEnd })
  useEffect(() => {
    tell.current = { onCover, onEnd }
  })
  useEffect(() => {
    const layer = createPixelLayer({ zIndex: 900 })
    const { canvas: cnv, ctx } = layer
    cnv.parentElement.style.pointerEvents = 'auto' // no clicks while they're shut
    let W = 0
    let H = 0
    let left = null
    let right = null
    const fit = () => {
      if (cnv.width === W && cnv.height === H) return
      W = cnv.width
      H = cnv.height
      const half = Math.ceil(W / 2)
      left = leaf(half, H)
      right = canvas(half, H)
      const g = right.getContext('2d')
      g.translate(half, 0)
      g.scale(-1, 1)
      g.drawImage(left, 0, 0)
    }
    const ground = SIGN_H - 12
    const wide = Math.min(108, Math.ceil(window.innerWidth / PX) - 8)
    let sign = null
    const paintSign = (art) => {
      sign = signboard(wide, (g) => {
        if (to === 'home') {
          const { day } = homeArt().house
          return g.drawImage(day, Math.round((wide - day.width) / 2), ground - day.height + 2)
        }
        const farm = createFarm({ rand: Math.random })
        const colors = Object.keys(SHEEP_COLORS)
        if (art) [[2, -5, null], [33, -7, colors[4]], [18, 2, colors[5]]].forEach(([x, y, color]) => g.drawImage(frameOf(farm.artFor(art, { breed: 'sheep', color }), 'sheep', 1, 'idle', 0, 0), x + 4, ground - FEET + y))
        const { sit } = dogArt()
        g.drawImage(sit[-1], wide - sit[-1].width - 10, ground - sit[-1].height + 5)
      })
    }
    paintSign(null)
    if (to === 'party') loadFlockArt().then(paintSign).catch(() => {})

    let time = 0 // since they began to shut; then since the new place was ready
    let stage = 'shut'
    let calm = 0
    let dust = []
    const update = () => {
      time++
      for (const d of dust) d.age++
      dust = dust.filter((d) => d.age < 22)
      if (stage === 'shut' && time >= SHUT) {
        stage = 'closed'
        time = 0
        sfx.doorsShut()
        dust = Array.from({ length: 26 }, (_, i) => ({ x: W / 2 + (Math.random() - 0.5) * 24, y: (i / 26) * H + Math.random() * 8, dx: Math.random() - 0.5, age: Math.floor(Math.random() * 6) }))
      } else if (stage === 'closed' && time === 3) {
        tell.current.onCover()
      } else if (stage === 'closed' && time >= SIGN_DOWN + READ + SIGN_UP && calm > 4) {
        // (once the new place has been painted: it can take a moment)
        stage = 'open'
        time = 0
        sfx.doorsOpen(to)
      } else if (stage === 'open' && time > OPEN) {
        stage = 'done'
        tell.current.onEnd()
      }
    }
    let lastDraw = performance.now()
    const paint = () => {
      fit()
      const now = performance.now()
      calm = now - lastDraw < 45 ? calm + 1 : 0
      lastDraw = now
      ctx.clearRect(0, 0, W, H)
      if (stage === 'done') return true
      const half = Math.ceil(W / 2)
      const shut = stage === 'shut' ? easeIn(Math.min(1, time / SHUT)) : stage === 'open' ? 1 - easeOut(Math.min(1, time / OPEN)) : 1
      const knockBack = stage === 'closed' && time < 7 ? [0, 2, 3, 2, 1, 1, 0][time] : 0
      const x = Math.round((shut - 1) * (half + 4)) - knockBack
      ctx.drawImage(left, x, 0)
      ctx.drawImage(right, W - half - x, 0)
      for (const d of dust) {
        ctx.globalAlpha = 0.8 * (1 - d.age / 22)
        ctx.fillStyle = '#f0e4b8'
        const size = 2 + Math.floor(d.age / 6)
        ctx.fillRect(Math.round(d.x + d.dx * d.age * 2), Math.round(d.y - d.age / 3), size, size)
      }
      ctx.globalAlpha = 1
      if (stage !== 'closed' || !sign) return true
      // the sign, down on its ropes and up again
      const rest = Math.round(H * 0.42 - SIGN_H / 2)
      const up = -SIGN_H - 6
      const away = time - SIGN_DOWN - READ
      const t = away > 0 ? 1 - easeIn(Math.min(1, away / SIGN_UP)) : easeOut(Math.min(1, time / SIGN_DOWN))
      const swing = away <= 0 && time > SIGN_DOWN && time < SIGN_DOWN + 12 ? Math.round(Math.sin((time - SIGN_DOWN) / 2) * 1.5) : 0
      const y = Math.round(up + (rest - up) * t) + swing
      const sx = Math.round((W - wide) / 2)
      for (const rx of [sx + 14, sx + wide - 17]) {
        ctx.fillStyle = '#000000'
        ctx.fillRect(rx - 1, 0, 4, Math.max(0, y))
        ctx.fillStyle = '#d9c08a'
        ctx.fillRect(rx, 0, 2, Math.max(0, y))
        ctx.fillStyle = '#a88f5c'
        for (let k = (y % 4) + 1; k < y; k += 4) ctx.fillRect(rx, k, 2, 1)
      }
      ctx.drawImage(sign, sx, y)
      return true
    }
    fit()
    const stop = fixedLoop(update, paint)
    return () => {
      stop()
      layer.destroy()
    }
  }, [to])
  return null
}
