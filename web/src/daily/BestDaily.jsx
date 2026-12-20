// The title screen's side card: your best daily score, from this device's
// saved scores (best.js).
import { useState } from 'react'
import { bestDaily } from './best'
import { dailyNumber } from './titles'
import Sticker from './Sticker'
import './BestDaily.css'

export default function BestDaily() {
  const [best] = useState(bestDaily)
  return (
    <aside className="best-daily" aria-label="Your best daily">
      <p className="best-daily__title">
        <Sticker name="crown" />
        Your best daily
      </p>
      {best ? (
        <>
          <p className="best-daily__score">
            {best.total}
            <small> / {best.max}</small>
          </p>
          <p className="best-daily__about">
            {dailyNumber(best.day) > 0 && `Daily #${dailyNumber(best.day)} · `}
            {best.played} played
          </p>
        </>
      ) : (
        <p className="best-daily__about">Play today&apos;s daily to set one!</p>
      )}
    </aside>
  )
}
