// The title screen's side card: your farm. Your rank and the way to the next
// one, the day's job, your best daily, and the sheep you've collected.
import { useCallback, useState } from 'react'
import Puff from '../friends/Puff'
import Kennel, { DogFace } from './Kennel'
import MyFlock from './MyFlock'
import { JobLine, RankBar } from './FarmProgress'
import { myFlock } from './collection'
import { bestDaily } from './best'
import { useDog } from '../scene/dogStore'
import PixelIcon from '../components/PixelIcon'
import Sticker from './Sticker'
import './BestDaily.css'

const dateOf = (day) => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })

/** `farm`: myFarm(). `onVisit`: go out and herd them (scene/VisitFarm.jsx). */
export default function BestDaily({ farm, onVisit }) {
  const [best] = useState(bestDaily)
  const [flock] = useState(myFlock)
  const [open, setOpen] = useState(null) // 'flock' or 'kennel'
  const dog = useDog()
  const close = useCallback(() => setOpen(null), [])
  const mine = flock.sheep.filter((s) => s.owned)
  return (
    <>
      <aside className="best-daily" aria-label="Your farm">
        <h2 className="best-daily__title">Your farm</h2>
        <RankBar rank={farm.rank} />
        <div className="best-daily__lines">
          <JobLine job={farm.job} />
          <p className={`job best-daily__best${best ? '' : ' is-empty'}`}>
            <Sticker name="crown" />
            <span>
              <strong>Best daily score</strong>
              <small>{best ? `${best.total}/${best.max} on ${dateOf(best.day)}` : "None yet. Play today's!"}</small>
            </span>
          </p>
        </div>
        <div className="best-daily__buttons">
          <button type="button" onClick={() => setOpen('flock')}>
            <Puff color={mine.at(-1)?.color ?? 'white'} action={mine.length ? 'walking' : 'idle'} className={mine.length ? '' : 'is-hidden'} />
            <span>
              My sheep &amp; badges
              <small className="best-daily__tally">
                {flock.count}/{flock.of}
              </small>
            </span>
          </button>
          <button type="button" aria-label={`${dog.name}: change how your sheepdog looks`} onClick={() => setOpen('kennel')}>
            <DogFace />
            Dress up {dog.name}
          </button>
          <button type="button" className="best-daily__visit" onClick={onVisit}>
            <PixelIcon name="crook" />
            Herd your sheep
          </button>
        </div>
      </aside>
      {/* (outside the card: it's moved into place, which would trap the pop-up) */}
      {open === 'flock' && <MyFlock flock={flock} onClose={close} />}
      {open === 'kennel' && <Kennel level={farm.rank.level} onClose={close} />}
    </>
  )
}
