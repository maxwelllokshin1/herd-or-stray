// While you look at the title screen, the places you can go from it are painted
// in the gaps between frames (warm.js): your farm, the party's green, the
// barn doors, the hand that slaps the cards. So each is ready when you get there.
import { PX } from '../effects/pixelCanvas'
import { ART_PX, partyAhead } from '../friends/partyField'
import { SHEEP_COLORS } from '../friends/puffs'
import { isStill } from '../daily/moves'
import { leaf } from './doorArt'
import { createFarm } from './farm'
import { loadFlockArt } from './flockArt'
import { crookCursor, farmAhead, fieldTop } from './foldArt'
import { handArt } from './handArt'
import { farmScale, foldFor } from './herding'
import { loadScenery } from './scenery'
import { spritesHere } from './sprites'
import { warm } from './warm'

/** `colors`: the sheep you've won. */
export async function paintAhead(colors) {
  try {
    const [scenery, flockArt] = await Promise.all([loadScenery(), loadFlockArt()])
    const { innerWidth: w, innerHeight: h } = window
    const [W, H] = [w, h].map((n) => Math.ceil(n / farmScale()))
    const farm = createFarm({ rand: Math.random })
    const wool = (colors.length > 2 ? colors : Object.keys(SHEEP_COLORS)).map((color) => () => farm.artFor(flockArt, { breed: 'sheep', color })?.sheep[1].walking)
    warm(
      handArt,
      () => leaf(Math.ceil(Math.ceil(w / PX) / 2), Math.ceil(h / PX)),
      ...wool,
      crookCursor,
      spritesHere,
      ...farmAhead(W, H, foldFor({ W, H, top: fieldTop(H) })),
      ...partyAhead(Math.ceil(w / ART_PX), Math.ceil(h / ART_PX), scenery, isStill()),
    )
  } catch {
    // (then each is painted as you get to it)
  }
}
