// The title screen's side card: your farm. Your rank and the way to the next
// one, the day's job, your best daily, and the sheep you've collected.
import { useState } from 'react'
import Puff from '../friends/Puff'
import MyFlock from './MyFlock'
import { JobLine, RankBar } from './FarmProgress'
import { myFlock } from './collection'
import { bestDaily } from './best'
import Sticker from './Sticker'
import './BestDaily.css'

const dateOf = (day) => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })

/** `farm`: myFarm(). `onVisit`: put the panels away and look round the meadow. */
export default function BestDaily({ farm, onVisit }) {
  const [best] = useState(bestDaily)
  const [flock] = useState(myFlock)
  const [open, setOpen] = useState(false)
  const mine = flock.sheep.filter((s) => s.owned)
  return (
    <>
      <aside className="best-daily" aria-label="Your farm">
        <RankBar rank={farm.rank} />
        <JobLine job={farm.job} />
        <p className={`best-daily__best${best ? '' : ' is-empty'}`}>
          <Sticker name="crown" />
          <span>
            <strong>Best daily</strong>
            <small>{best ? `${best.total}/${best.max} on ${dateOf(best.day)}` : "None yet. Play today's!"}</small>
          </span>
        </p>
        <div className="best-daily__buttons">
          <button type="button" onClick={() => setOpen(true)}>
            <Puff color={mine.at(-1)?.color ?? 'white'} action={mine.length ? 'walking' : 'idle'} className={mine.length ? '' : 'is-hidden'} />
            Flock {flock.count}/{flock.of}
          </button>
          <button type="button" onClick={onVisit}>
            Visit farm
          </button>
        </div>
      </aside>
      {/* (outside the card: it's moved into place, which would trap the pop-up) */}
      {open && <MyFlock flock={flock} onClose={() => setOpen(false)} />}
    </>
  )
}
