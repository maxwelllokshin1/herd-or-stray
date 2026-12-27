// Little pixel icons, drawn right here on a 12 x 12 grid (one letter = one
// pixel, see INK), in the game's own colours. Use <PixelIcon name="harp" />,
// or iconUrl(name) for a CSS background.
const INK = {
  k: '#2a1d3a', w: '#fff6d8', y: '#ffd23a', o: '#e09a10', r: '#e84a2e', g: '#4cbc2c', d: '#2f8a3a', p: '#a05ac0',
  l: '#d3b2e6', m: '#f7a8c4', b: '#8a5a34', t: '#d9a066', s: '#8fd0f0', n: '#3f7fd0', e: '#c9c2b0', i: '#4a4458', j: '#8d86a0',
}

const GRIDS = {
  crook: `
....kkkk....
...kttttk...
..kttkkttk..
..ktk..ktk..
..ktk..ktk..
...k...kbk..
......kbk...
.....kbk....
....kbk.....
...kbk......
..kbk.......
...k........`,
  tower: `
.....kk.....
....kssk....
...kssssk...
..kkkkkkkk..
...keeeek...
...keekek...
...keeeek...
...kekeek...
...keeeek...
..keekkeek..
.dkeekkeekd.
kddddddddddk`,
  pot: `
...e...e....
....e...e...
...e...e....
.kkkkkkkkkk.
kttottgtottk
kkkkkkkkkkkk
kiiiiiiiiiik
.kijjiiiiik.
.kijiiiiiik.
..kiiiiiik..
.rkkkkkkkko.
.oryoroyror.`,
  ram: `
.kkk....kkk.
kttbk..kbttk
ktkbkkkkbktk
kttwwwwwwttk
.kkwwwwwwkk.
..kiiiiiik..
.kkiyiiyikk.
..kiiiiiik..
..kiiiiiik..
...kijjik...
...kiiiik...
....kkkk....`,
  signpost: `
.....kk.....
.....ktk....
kkkkkkkkkk..
kttttttttkk.
kttbbbbtttk.
kkkkkkkkkk..
....kbkkkkkk
..kkkttttttk
.kttttbbbttk
..kkkkkkkkkk
....kbtk....
.ddddddddd..`,
  harp: `
.kkk....kkk.
kyyykkkkyyk.
kyoyyyyyyok.
.kyookkooyk.
.kykekekkyk.
.kykekekyk..
.kykekekyk..
.kykekkyk...
.kykekyk....
.kykkyk.....
kyyyyk......
.kkkk.......`,
  shamrock: `
....kkkk....
...kggggk...
...kggggk...
.kkkgddgkkk.
kggggddggggk
kggddddddggk
kggggkkggggk
.kkkkkdkkkk.
.....kdk....
.....kdk....
....kdk.....
....kk......`,
  turf: `
.....k......
....kok.....
...kryok....
...kryyok.k.
..kroyyokrk.
.krroywyork.
.kroywwyork.
..kroywork..
.kkkkkkkkkk.
kbbkbbbbkbbk
kbbbbkbbbbbk
.kkkkkkkkkk.`,
  dog: `
.kk......kk.
kiik....kiik
kiiikkkkiiik
kiiiiwwiiiik
.kiiiwwiiik.
.kikiwwikik.
.kiiiwwiiik.
..kiwwwwik..
..kwwkkwwk..
...kwwwwk...
....krrk....
.....kk.....`,
  wool: `
............
...kkkkk....
..kwwwwwkk..
.kwwewwwwwk.
kwwwwwwewwwk
kwewwwwwwwwk
kwwwwewwwwek
kwwwwwwwwwek
.kewwewwwek.
..keeeeeek..
...kkkkkk...
............`,
}

const cells = (name) =>
  GRIDS[name]
    .trim()
    .split('\n')
    .flatMap((row, y) => [...row].map((ch, x) => ({ x, y, fill: INK[ch] })))
    .filter((c) => c.fill)

const svgs = new Map()
/** The icon as a picture address, for <img> and CSS. */
export function iconUrl(name) {
  if (!svgs.has(name)) {
    const rects = cells(name).map((c) => `<rect x="${c.x}" y="${c.y}" width="1.02" height="1.02" fill="${c.fill}"/>`).join('')
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 12 12" width="48" height="48" shape-rendering="crispEdges">${rects}</svg>`
    svgs.set(name, `data:image/svg+xml,${encodeURIComponent(svg)}`)
  }
  return svgs.get(name)
}
