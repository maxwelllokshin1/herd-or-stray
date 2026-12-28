// Timings and effects the cards share.
import { useCallback, useEffect, useRef, useState } from 'react'
import * as sfx from '../audio/sfx'
import { addParticles, pick, rand } from '../effects/particles'

export const FLIP_MS = 280 // each half of a turn, and a toss or a deal (Cards.css)
export const SLAP_MS = 640 // a hand swings in and slaps the card over (Cards.css, and sfx.slap)
export const isStill = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

const CONFETTI = ['#4cbc2c', '#a05ac0', '#ffd23a', '#fff6d8', '#e84a2e']

/** Pixel confetti, out of the top corners of the card. */
export function celebrate() {
  if (isStill()) return
  const box = document.querySelector('.flip .daily-card, .daily .daily-card')?.getBoundingClientRect()
  if (!box) return
  addParticles(
    Array.from({ length: 90 }, (_, i) => {
      const left = i % 2 === 0
      return {
        x: left ? box.left + 10 : box.right - 10,
        y: box.top + 20,
        vx: rand(0.5, 6) * (left ? 1 : -1),
        vy: rand(-9, -2),
        gravity: 0.22,
        drag: 0.98,
        delay: Math.floor(rand(0, 14)),
        size: pick([1, 2, 2, 3]),
        colour: pick(CONFETTI),
      }
    }),
  )
}

/**
 * Moving a card: [turn (for FlipCard), move(off, on, change)]. move() takes the
 * card off (off: slap or toss), does `change` while it can't be seen, and brings
 * the next one on (on: in, deal or null). A question's clock starts in `change`,
 * so every side gets the same time. `first`: how the card arrives to begin with.
 */
export function useCardMoves(first = null) {
  const [turn, setTurn] = useState(first && { kind: first })
  const moving = useRef(false)
  useEffect(() => {
    if (!first) return
    const t = setTimeout(() => setTurn((now) => (now?.kind === first ? null : now)), FLIP_MS)
    return () => clearTimeout(t)
  }, [first])
  const move = useCallback(async (off, on, change) => {
    if (moving.current) return
    moving.current = true
    if (off === 'slap') sfx.slap()
    setTurn({ kind: off })
    await new Promise((done) => setTimeout(done, off === 'slap' && !isStill() ? SLAP_MS : FLIP_MS))
    await change?.()
    setTurn(on && { kind: on })
    setTimeout(() => {
      moving.current = false
      setTurn(null)
    }, FLIP_MS)
  }, [])
  return [turn, move]
}
