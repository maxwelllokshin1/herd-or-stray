import { PX } from './pixelCanvas'

function alphaOf(colour) {
  if (!colour || colour === 'transparent') return 0
  const m = colour.match(/rgba?\(([^)]+)\)/)
  if (!m) return 1
  const parts = m[1].split(/[\s,/]+/).filter(Boolean)
  if (parts.length < 4) return 1
  const a = parts[3]
  return a.endsWith('%') ? parseFloat(a) / 100 : parseFloat(a)
}

/**
 * Approximates how an element looks as a grid of PX-sized pixels: background,
 * border and text. Good enough for letters, buttons and inputs, which is all
 * the effects need. Returns [{ x, y, colour, row }] in CSS px (viewport).
 */
export function rasterize(el) {
  const rect = el.getBoundingClientRect()
  const cs = getComputedStyle(el)
  const w = Math.max(1, Math.ceil(rect.width / PX))
  const h = Math.max(1, Math.ceil(rect.height / PX))

  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const g = canvas.getContext('2d', { willReadFrequently: true })

  if (alphaOf(cs.backgroundColor) > 0) {
    g.fillStyle = cs.backgroundColor
    g.fillRect(0, 0, w, h)
  }
  if (parseFloat(cs.borderTopWidth) > 0 && alphaOf(cs.borderTopColor) > 0) {
    g.fillStyle = cs.borderTopColor
    g.fillRect(0, 0, w, 1)
    g.fillRect(0, h - 1, w, 1)
    g.fillRect(0, 0, 1, h)
    g.fillRect(w - 1, 0, 1, h)
  }

  const isInput = el.tagName === 'INPUT'
  const text = (isInput ? el.value || el.placeholder : el.textContent).trim()
  if (text) {
    // burning letters have transparent text; their pixels come out as flame
    g.fillStyle = alphaOf(cs.color) > 0 ? cs.color : '#ff7a1a'
    if (isInput && !el.value) g.globalAlpha = 0.5
    g.font = `${cs.fontStyle} ${cs.fontWeight} ${parseFloat(cs.fontSize) / PX}px ${cs.fontFamily}`
    g.textBaseline = 'middle'
    if (isInput) {
      g.textAlign = 'left'
      g.fillText(text, (parseFloat(cs.paddingLeft) + parseFloat(cs.borderLeftWidth)) / PX, h / 2)
    } else {
      g.textAlign = 'center'
      g.fillText(text, w / 2, h / 2)
    }
  }

  const data = g.getImageData(0, 0, w, h).data
  const cells = []
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4
      if (data[i + 3] < 100) continue
      cells.push({
        x: rect.left + x * PX,
        y: rect.top + y * PX,
        row: y,
        colour: `rgb(${data[i]}, ${data[i + 1]}, ${data[i + 2]})`,
      })
    }
  }
  return cells
}
