import { useEffect, useRef } from 'react'

const W = 14 // fire canvas size, in fire-pixels
const H = 26
const FPS = 15 // low frame rate on purpose, it reads as sprite animation

// young → old: hot core, flame, embers, smoke
const COLOURS = ['#fffbe0', '#ffe14d', '#ffb020', '#ff7a1a', '#e2401c', '#9c1f17', '#4a2a2a']

export default function PixelFire() {
  const ref = useRef(null)

  useEffect(() => {
    const ctx = ref.current.getContext('2d')
    let particles = []
    let last = 0
    let raf

    const spawn = () => {
      // flame body: rises from the base, narrower toward the middle
      for (let i = 0; i < 6; i++) {
        const spread = (Math.random() + Math.random() - 1) * (W * 0.4)
        particles.push({
          x: W / 2 + spread,
          y: H - 1,
          vx: -spread * 0.04 + (Math.random() - 0.5) * 0.3,
          vy: -(0.8 + Math.random() * 0.9),
          life: 0,
          maxLife: 8 + Math.random() * 8,
          spark: false,
        })
      }
      // the odd spark that shoots higher
      if (Math.random() < 0.35) {
        particles.push({
          x: W / 2 + (Math.random() - 0.5) * W * 0.5,
          y: H - 6,
          vx: (Math.random() - 0.5) * 0.8,
          vy: -(1.6 + Math.random()),
          life: 0,
          maxLife: 10 + Math.random() * 6,
          spark: true,
        })
      }
    }

    const draw = (now) => {
      raf = requestAnimationFrame(draw)
      if (now - last < 1000 / FPS) return
      last = now

      spawn()
      ctx.clearRect(0, 0, W, H)
      particles = particles.filter((p) => p.life < p.maxLife && p.y > -1)

      for (const p of particles) {
        p.life += 1
        p.x += p.vx
        p.y += p.vy
        p.vx *= 0.9
        const t = p.life / p.maxLife
        const colour = p.spark
          ? COLOURS[Math.min(4, 1 + Math.floor(t * 4))]
          : COLOURS[Math.min(COLOURS.length - 1, Math.floor(t * COLOURS.length))]
        const size = !p.spark && t < 0.35 ? 2 : 1
        ctx.fillStyle = colour
        ctx.fillRect(Math.round(p.x), Math.round(p.y), size, size)
      }
    }

    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [])

  return <canvas ref={ref} className="pixel-fire" width={W} height={H} aria-hidden="true" />
}
