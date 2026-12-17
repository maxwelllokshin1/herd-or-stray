// The wolf and the sheep costume it hides in, read from the sprite folders
// (frames 32x32 pixel art saved at 4x, facing right):
//
//   assets/sprites/wolf/running/   the wolf running
//   assets/sprites/wolf/fatness/   the wolf standing, thin to fat
//   assets/sprites/wolf/hiden/     the costume: zipped shut, then the wolf
//                                  showing more and more, then (the last
//                                  frame) the empty costume left on the grass
import { flipped } from './pixels'
import { feetOf, framesIn } from './spriteFolders'

export const MAX_FAT = 4

const files = import.meta.glob('../assets/sprites/wolf/*/*.png', { eager: true, query: '?url', import: 'default' })

let cached = null

/**
 * { 1: { run, fat, costume, skin }, -1: {...}, feet, costumeFeet, skinFeet }
 * where costume holds the costume frames from shut to nearly open and skin is
 * the empty costume.
 */
export function loadWolfArt() {
  cached ??= (async () => {
    const [run, fat, hiden] = await Promise.all(['running', 'fatness', 'hiden'].map((f) => framesIn(files, `wolf/${f}`)))
    const costume = hiden.slice(0, -1)
    const skin = hiden[hiden.length - 1]
    const right = { run, fat, costume, skin }
    const left = { run: run.map(flipped), fat: fat.map(flipped), costume: costume.map(flipped), skin: flipped(skin) }
    return { 1: right, [-1]: left, feet: feetOf([...run, ...fat]), costumeFeet: feetOf(costume), skinFeet: feetOf([skin]) }
  })()
  return cached
}

/** Which standing frame (thin to fat) for a fatness of 0..MAX_FAT. */
export const fatFrame = (frames, fat) => frames[Math.min(frames.length - 1, Math.ceil((fat / MAX_FAT) * (frames.length - 1)))]

/** The costume frame for a zipper opened by f (0 = shut, just under 1 = nearly out). */
export const costumeFrame = (frames, f) => frames[f <= 0 ? 0 : Math.min(frames.length - 1, 1 + Math.floor(f * (frames.length - 1)))]
