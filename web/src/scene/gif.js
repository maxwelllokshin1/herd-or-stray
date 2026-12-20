// A small GIF reader: an animated GIF's frames as canvases, so the meadow can
// play them on its own canvas. (Drawing a GIF straight onto a canvas only
// shows its first frame in some browsers.)
import { canvas } from './pixels'

/** The GIF at `url` as [{ frame: canvas (the whole picture), ms }]. */
export async function gifFrames(url) {
  const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer())
  return decode(bytes)
}

function decode(b) {
  let p = 0
  const u8 = () => b[p++]
  const u16 = () => b[p++] | (b[p++] << 8)
  const text = String.fromCharCode(...b.subarray(0, 6))
  if (!/^GIF8[79]a$/.test(text)) throw new Error('not a GIF')
  p = 6
  const W = u16()
  const H = u16()
  const flags = u8()
  p += 2 // background colour, aspect
  const colours = (n) => {
    const t = b.subarray(p, p + n * 3)
    p += n * 3
    return t
  }
  const global = flags & 0x80 ? colours(1 << ((flags & 7) + 1)) : null

  const out = []
  const screen = canvas(W, H)
  const sg = screen.getContext('2d', { willReadFrequently: true })
  let gce = { delay: 100, transparent: -1, disposal: 0 }

  const subBlocks = () => {
    const parts = []
    let n
    while ((n = u8())) {
      parts.push(b.subarray(p, p + n))
      p += n
    }
    const all = new Uint8Array(parts.reduce((s, x) => s + x.length, 0))
    let o = 0
    for (const x of parts) {
      all.set(x, o)
      o += x.length
    }
    return all
  }

  while (p < b.length) {
    const kind = u8()
    if (kind === 0x3b) break // the end
    if (kind === 0x21) {
      const label = u8()
      if (label === 0xf9) {
        u8() // block size (4)
        const f = u8()
        const delay = u16()
        const t = u8()
        u8() // terminator
        gce = { delay: (delay || 10) * 10, transparent: f & 1 ? t : -1, disposal: (f >> 2) & 7 }
      } else subBlocks()
      continue
    }
    if (kind !== 0x2c) break // not something we know: stop here
    const x = u16()
    const y = u16()
    const w = u16()
    const h = u16()
    const f = u8()
    const table = f & 0x80 ? colours(1 << ((f & 7) + 1)) : global
    const interlaced = !!(f & 0x40)
    const minCode = u8()
    const indices = lzw(subBlocks(), minCode, w * h)

    const before = gce.disposal === 3 ? sg.getImageData(0, 0, W, H) : null
    const patch = sg.getImageData(x, y, w, h)
    const rows = interlaced ? interlaceOrder(h) : null
    for (let i = 0; i < w * h; i++) {
      const idx = indices[i]
      if (idx === gce.transparent || idx == null) continue
      const row = rows ? rows[Math.floor(i / w)] : Math.floor(i / w)
      const o = (row * w + (i % w)) * 4
      patch.data[o] = table[idx * 3]
      patch.data[o + 1] = table[idx * 3 + 1]
      patch.data[o + 2] = table[idx * 3 + 2]
      patch.data[o + 3] = 255
    }
    sg.putImageData(patch, x, y)
    const frame = canvas(W, H)
    frame.getContext('2d').drawImage(screen, 0, 0)
    out.push({ frame, ms: gce.delay })
    // how this frame leaves the screen for the next one
    if (gce.disposal === 2) sg.clearRect(x, y, w, h)
    else if (before) sg.putImageData(before, 0, 0)
    gce = { delay: 100, transparent: -1, disposal: 0 }
  }
  return out
}

// rows of an interlaced image, in the order they're stored
function interlaceOrder(h) {
  const order = []
  for (const [start, step] of [
    [0, 8],
    [4, 8],
    [2, 4],
    [1, 2],
  ])
    for (let r = start; r < h; r += step) order.push(r)
  return order
}

// GIF's LZW: codes of growing width, a clear code and an end code
function lzw(data, minCode, size) {
  const out = new Uint8Array(size)
  const clear = 1 << minCode
  const end = clear + 1
  let width = minCode + 1
  let next = end + 1
  const prefix = new Int32Array(4096)
  const suffix = new Uint8Array(4096)
  const first = new Uint8Array(4096)
  for (let i = 0; i < clear; i++) {
    prefix[i] = -1
    suffix[i] = i
    first[i] = i
  }
  const stack = new Uint8Array(4097)
  let bits = 0
  let acc = 0
  let o = 0
  let prev = -1
  for (const byte of data) {
    acc |= byte << bits
    bits += 8
    while (bits >= width) {
      const code = acc & ((1 << width) - 1)
      acc >>>= width
      bits -= width
      if (code === clear) {
        width = minCode + 1
        next = end + 1
        prev = -1
        continue
      }
      if (code === end) return out
      let c = code
      let sp = 0
      if (prev === -1) {
        if (o < size) out[o++] = suffix[code]
        prev = code
        continue
      }
      if (code >= next) {
        // the code being defined right now: the previous string plus its own first letter
        stack[sp++] = first[prev]
        c = prev
      }
      while (c >= clear) {
        stack[sp++] = suffix[c]
        c = prefix[c]
      }
      stack[sp++] = c
      if (next < 4096) {
        prefix[next] = prev
        suffix[next] = c // the first letter of this code's string
        first[next] = first[prev]
        next++
        if (next === 1 << width && width < 12) width++
      }
      while (sp && o < size) out[o++] = stack[--sp]
      prev = code
    }
  }
  return out
}
