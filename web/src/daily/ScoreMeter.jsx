import { useEffect, useRef, useState } from 'react'
import * as sfx from '../audio/sfx'
import Sticker from './Sticker'
import { isStill } from './moves'
import { MAX_POINTS } from './titles'

// A score that counts up fast from 0; a higher score takes a little longer to
// climb. The title stamps in once it lands (and onLand is called). With `max` it
// reads value/max, without it's one answer's: "+90".
export default function ScoreMeter({ value, max, title, sticker, best, big = false, onLand }) {
  const still = isStill()
  const [counted, setShown] = useState(0)
  const shown = still ? value : counted
  const most = max ?? MAX_POINTS
  const land = useRef(onLand)
  useEffect(() => {
    if (still) {
      land.current?.()
      return
    }
    const ms = 300 + Math.min(1, value / most) * 900
    let start = null
    let step = 0
    let id = requestAnimationFrame(function tick(now) {
      start ??= now
      const t = Math.min(1, (now - start) / ms)
      const v = Math.round(value * (1 - (1 - t) ** 3))
      setShown(v)
      // a rising tick for every 1/12 of the way up
      const s = Math.floor((v / most) * 12)
      if (s > step && t < 1) sfx.climb(Math.min(1, v / most))
      step = s
      if (t < 1) id = requestAnimationFrame(tick)
      else land.current?.()
    })
    return () => cancelAnimationFrame(id)
  }, [value, most, still])
  const landed = shown === value
  return (
    <div className={`score-meter${big ? ' score-meter--big' : ''}${landed && best ? ' score-meter--best' : ''}`}>
      <p className="score-meter__number">
        {max == null ? `+${shown}` : shown}
        {max != null && <span>/{max}</span>}
      </p>
      <p className={`score-meter__title${landed ? ' score-meter__title--in' : ''}`}>
        {sticker && <Sticker name={sticker} />}
        {title}
      </p>
    </div>
  )
}
