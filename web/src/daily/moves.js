// Timings and effects the cards share.
import { addParticles, pick, rand } from '../effects/particles'

export const FLIP_MS = 280 // each half of a turn, and a toss or a deal (Cards.css)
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
