import { memo } from 'react'
import { puffUrl } from './puffs'
import { useFriendsArt } from './art'
import { sheetStyle, useSprites } from './sprites'

// how long each frame shows: the main game's pace (FRAME_STEPS in scene/flockArt.js, at
// 60 a second), but a slower walk, to go with the slower amble across the meadow
const FRAME_MS = { idle: 500, walking: 230, sniff: 233, eating: 200 }

/**
 * A player's sheep: the game's sheep sprite with its wool in their colour
 * (sprites.js), playing `action` (idle, walking, sniff or eating) and facing right
 * (facing 1) or left (-1). Your own art in assets/friends/sheep comes first;
 * the little cloud puff shows only until the sprites have loaded. `empty`: just
 * the room it takes up.
 */
function Puff({ color, className = '', title, action = 'idle', facing = 1, empty = false }) {
  const own = useFriendsArt().sheep[color]
  const sheet = useSprites()?.sheep[color]?.[action]
  const flip = facing < 0 ? { scale: '-1 1' } : null
  if (!own && sheet) {
    return (
      // (the outer box bobs and hops; the inner one plays the frames)
      <span className={`puff sprite ${className}`} style={{ '--w': sheet.w, '--h': sheet.h }} role={title ? 'img' : undefined} aria-label={title} title={title}>
        {!empty && <span className="sprite__sheet" style={{ ...sheetStyle(sheet, FRAME_MS[action] * sheet.n), ...flip }} />}
      </span>
    )
  }
  return (
    <img
      className={`puff ${className}`}
      src={own?.url ?? puffUrl(color)}
      style={{ '--w': own?.w ?? 18, ...flip }}
      alt={title ?? ''}
      title={title}
      draggable={false}
    />
  )
}

export default memo(Puff) // (a party has dozens, and most are just as they were)
