import sheepUrl from '../assets/sprites/sheep.png'
import { canvas } from './pixels'

const SIZE = 32 // the sheep is 32x32 pixel art, saved at 4x

// Leg layout of sheep.png (native pixels): each leg's centre column on row 24,
// hooves on row 25. Rows 0-23 are the body and stay exactly as drawn.
const LEGS = [6, 10, 19, 23]
const BACK = [0, 1]
const FRONT = [2, 3]
const LEG_ROW = 24
const HOOF_ROW = 25

// Builds animation frames from the single sheep sprite by redrawing only its
// legs (and bobbing the body), so edits to sheep.png carry over.
export function loadSheepFrames() {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      const base = canvas(SIZE, SIZE)
      const g = base.getContext('2d', { willReadFrequently: true })
      g.imageSmoothingEnabled = false
      g.drawImage(img, 0, 0, SIZE, SIZE)
      const src = g.getImageData(0, 0, SIZE, SIZE)

      const make = ({ legs, bob = 0 }) => {
        const out = new ImageData(SIZE, SIZE)
        const get = (x, y) => (x < 0 || y < 0 || x >= SIZE || y >= SIZE ? null : src.data.slice((y * SIZE + x) * 4, (y * SIZE + x) * 4 + 4))
        const set = (x, y, rgba) => {
          if (x < 0 || y < 0 || x >= SIZE || y >= SIZE || !rgba) return
          out.data.set(rgba, (y * SIZE + x) * 4)
        }
        // body, optionally bobbed up a pixel
        for (let y = 0; y < LEG_ROW; y++) for (let x = 0; x < SIZE; x++) set(x, y - bob, get(x, y))
        const black = [0, 0, 0, 255]
        LEGS.forEach((cx, i) => {
          const { dx = 0, lift = 0 } = legs[i] ?? {}
          const fill = get(cx, LEG_ROW)
          const y = LEG_ROW - bob
          if (!lift) {
            set(cx + dx - 1, y, black)
            set(cx + dx, y, fill)
            set(cx + dx + 1, y, black)
            set(cx + dx, y + 1, black)
            set(cx + dx + 1, y + 1, black)
          } else {
            // tucked: just a hoof under the body
            set(cx + dx, y, black)
            set(cx + dx + 1, y, black)
          }
        })
        const c = canvas(SIZE, SIZE)
        c.getContext('2d').putImageData(out, 0, 0)
        return c
      }

      const legsWith = (back, front) => LEGS.map((_, i) => (BACK.includes(i) ? back : FRONT.includes(i) ? front : {}))
      resolve({
        run: [
          make({ legs: legsWith({ dx: -1 }, { dx: 1 }) }),
          make({ legs: legsWith({}, {}), bob: 1 }),
          make({ legs: legsWith({ dx: 1 }, { dx: -1 }) }),
          make({ legs: legsWith({}, {}) }),
        ],
        leap: make({ legs: legsWith({ dx: -2 }, { dx: 1, lift: 1 }) }),
        land: make({ legs: legsWith({ dx: 1 }, { dx: 1 }) }),
        height: HOOF_ROW + 1, // rows from the top of the sprite to below the hooves
        legSpan: [LEGS[0] - 1, LEGS[3] + 2], // x range that has to clear a fence
      })
    }
    img.onerror = reject
    img.src = sheepUrl
  })
}
