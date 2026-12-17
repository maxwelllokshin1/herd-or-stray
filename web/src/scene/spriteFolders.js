// Loads pixel-art frames from folders under assets/sprites. Each PNG is 32x32
// pixel art saved at 4x; it's shrunk back to 32x32 so one art pixel is one
// canvas pixel. Frames play in file-name order ("2.png" before "10.png").
import { canvas } from './pixels'

const SIZE = 32
const SCALE = 4

const load = (url) =>
  new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      const c = canvas(SIZE, SIZE)
      const g = c.getContext('2d')
      g.imageSmoothingEnabled = false
      g.drawImage(img, 0, 0, img.width, img.height, 0, 0, img.width / SCALE, img.height / SCALE)
      resolve(c)
    }
    img.onerror = reject
    img.src = url
  })

/**
 * The frames in `folder` (e.g. "wolf/running"), from an import.meta.glob of
 * PNG urls.
 */
export function framesIn(files, folder) {
  const paths = Object.keys(files)
    .filter((p) => p.includes(`/sprites/${folder}/`))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
  return Promise.all(paths.map((p) => load(files[p])))
}

/** The rows from the top of a frame to just below its lowest pixel. */
export function feetOf(frames) {
  let feet = 0
  for (const f of frames) {
    const d = f.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, f.width, f.height).data
    for (let y = f.height - 1; y >= feet; y--) {
      let any = false
      for (let x = 0; x < f.width && !any; x++) any = d[(y * f.width + x) * 4 + 3] > 0
      if (any) {
        feet = y + 1
        break
      }
    }
  }
  return feet
}

/** The box around every pixel drawn in any of the frames. */
export function boundsOf(frames) {
  let x0 = Infinity
  let y0 = Infinity
  let x1 = -1
  let y1 = -1
  for (const f of frames) {
    const d = f.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, f.width, f.height).data
    for (let y = 0; y < f.height; y++)
      for (let x = 0; x < f.width; x++)
        if (d[(y * f.width + x) * 4 + 3] > 0) {
          x0 = Math.min(x0, x)
          y0 = Math.min(y0, y)
          x1 = Math.max(x1, x)
          y1 = Math.max(y1, y)
        }
  }
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 }
}
