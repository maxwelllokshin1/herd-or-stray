// A sheepdog on a page: standing in one pose, or (walk, run, wag) moving.
// `look`: whose (dogStore.js); yours if you don't say.
import { useEffect, useRef } from 'react'
import { isStill } from '../daily/moves'
import { dogArt, useDog } from '../scene/dogStore'

const FRAME_MS = { walk: 200, run: 120, wag: 170 }

/** `scale`: screen pixels to each of its own (a number, or a CSS length to multiply). `facing`: 1 right, -1 left. */
export default function DogPicture({ look, pose = 'sit', scale = 2, facing = 1, className = '', title }) {
  const ref = useRef(null)
  const mine = useDog()
  const art = dogArt(look ?? mine)
  const frames = (pose === 'wag' ? [art.wag, art.stand] : [art[pose]].flat()).map((f) => f[facing])
  const { width: w, height: h } = frames[0]
  useEffect(() => {
    const ctx = ref.current.getContext('2d')
    let i = 0
    const draw = () => {
      ctx.clearRect(0, 0, w, h)
      ctx.drawImage(frames[i++ % frames.length], 0, 0)
    }
    draw()
    if (frames.length < 2 || isStill()) return
    const id = setInterval(draw, FRAME_MS[pose])
    return () => clearInterval(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [art, pose, facing])
  const by = typeof scale === 'number' ? `${scale}px` : scale
  return <canvas ref={ref} className={`dog-picture ${className}`} width={w} height={h} style={{ width: `calc(${w} * ${by})`, height: `calc(${h} * ${by})` }} role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true} title={title} />
}
