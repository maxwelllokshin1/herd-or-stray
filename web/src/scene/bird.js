// The bird, read from the sprite folders (32x32 pixel art saved at 4x,
// facing right):
//
//   assets/sprites/bird/fly/    flapping
//   assets/sprites/bird/talk/   perched, chirping
import { canvas, flipped } from './pixels'
import { boundsOf, framesIn } from './spriteFolders'

const files = import.meta.glob('../assets/sprites/bird/*/*.png', { eager: true, query: '?url', import: 'default' })

let cached = null

/**
 * { 1: { perch, fly }, -1: {...}, width, height, padBottom }: frames trimmed
 * to the bird, facing right (1) and left (-1). Play them in a loop.
 */
export function loadBirdFrames() {
  cached ??= (async () => {
    const [fly, talk] = await Promise.all([framesIn(files, 'bird/fly'), framesIn(files, 'bird/talk')])
    const box = boundsOf([...fly, ...talk])
    const trim = (f) => {
      const c = canvas(box.w, box.h)
      c.getContext('2d').drawImage(f, box.x, box.y, box.w, box.h, 0, 0, box.w, box.h)
      return c
    }
    const right = { perch: talk.map(trim), fly: fly.map(trim) }
    const left = { perch: right.perch.map(flipped), fly: right.fly.map(flipped) }
    return { 1: right, [-1]: left, width: box.w, height: box.h, padBottom: 0 }
  })()
  return cached
}
