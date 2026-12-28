// Fleeces with a pattern, for the fancier sheep (puffs.js): each says what
// colour the wool is at a spot on it. `u` and `v` count pixels from the wool's
// own left and top edge in that frame, so the pattern stays put on the sheep
// while it bobs, walks and grazes. A sheep's wool is about 26 by 18.
const bands = (colors, size, at) => colors[Math.max(0, Math.min(colors.length - 1, Math.floor(at / size)))]
const within = (u, v, spots) => spots.some(([x, y, r]) => (u - x) ** 2 + ((v - y) * 1.2) ** 2 <= r * r)
// little specks, scattered but always in the same places
const speck = (u, v, one) => (u * 7 + v * 13 + ((u * v) % 5) * 3) % one === 0

export const FLEECES = {
  // the sea, with rows of waves
  waves: (u, v) => ((v + [0, 1, 1, 0, -1, -1][u % 6] + 12) % 6 === 0 ? '#d8f4f6' : v > 9 ? '#2f86a8' : '#4fb3c4'),
  // a hillside in August
  heather: (u, v) => (speck(u, v, 7) ? '#f3a6d8' : speck(u + 3, v, 9) ? '#5f8f4a' : '#9a68b8'),
  speckle: (u, v) => (speck(u, v, 6) ? '#6b5f6b' : '#f6f0e2'),
  // the paint a farmer marks a flock with
  raddle: (u, v) => (within(u, v, [[7, 5, 4.4]]) ? '#e84a2e' : within(u, v, [[18, 6, 3.6]]) ? '#3f7fd0' : '#f6f3ec'),
  // brown patches on white
  jacob: (u, v) => (within(u, v, [[4, 4, 5], [16, 3, 4.6], [11, 12, 4], [23, 11, 4.4]]) ? '#7a5238' : '#fbf5e6'),
  // a sod of turf, still glowing
  turf: (u, v) => (speck(u, v, 11) ? '#ff9a2e' : speck(u + 5, v + 2, 13) ? '#ffd23a' : v > 10 ? '#5a3a2c' : '#74503a'),
  sunset: (u, v) => bands(['#ffd76a', '#ffb05a', '#ff8a6a', '#e8709a', '#a56cc4'], 3.4, v),
  tricolour: (u) => (u < 9 ? '#4cb86a' : u < 18 ? '#fbf8ee' : '#ff9d45'),
  starry: (u, v) => (speck(u, v, 17) ? '#fff2a8' : speck(u + 4, v + 1, 23) ? '#c8d8ff' : v < 6 ? '#5a5fb0' : '#454a94'),
  rainbow: (u, v) => bands(['#f0705e', '#ffab4e', '#ffe066', '#7fd08a', '#6fb4ee', '#b184dc'], 2.9, v),
  gold: (u, v) => (speck(u, v, 19) ? '#fffbe0' : (u + v) % 9 < 2 ? '#ffe884' : '#ffc933'),
}
const table = new Map()
/** The pattern called `name` as rgb triples: (u, v) => [r, g, b]. */
export const fleeceOf = (name) => (u, v) => {
  const hex = FLEECES[name](u, v)
  if (!table.has(hex)) {
    const n = parseInt(hex.slice(1), 16)
    table.set(hex, [n >> 16, (n >> 8) & 255, n & 255])
  }
  return table.get(hex)
}
