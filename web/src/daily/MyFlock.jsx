// The sheep and badges you collect (collection.js): the pop-up with all of them,
// and the box at the end of a night with what it won (or which sheep is next).
import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import * as sfx from '../audio/sfx'
import PixelIcon from '../components/PixelIcon'
import { JobLine, RankBar, Steps, Unlocked } from './FarmProgress'
import Puff from '../friends/Puff'
import Sticker from './Sticker'
import './MyFlock.css'

const LEVELS = ['bronze', 'silver', 'gold']
const FIRST_MS = 900 // the first box comes in once the score's counting

/** A sheep, or a badge's picture on a coin (its level sets the metal). */
function Picture({ item, title, still = false }) {
  if (item.kind === 'sheep') return <Puff color={item.color} action={item.owned && !still ? 'walking' : 'idle'} className={item.owned ? '' : 'is-hidden'} title={title} />
  const metal = item.owned ? (LEVELS[item.level - 1] ?? 'gold') : 'none'
  return (
    <span className={`badge badge--${metal}`} title={title}>
      {item.hidden ? '?' : item.pic.sticker ? <Sticker name={item.pic.sticker} /> : <PixelIcon name={item.pic.icon} />}
    </span>
  )
}

/** Your rank and the day's job, as they are now. */
export const FarmSoFar = ({ farm }) => (
  <>
    <RankBar rank={farm.rank} />
    <JobLine job={farm.job} />
  </>
)

/** The end of a night: what it won, and a new rank or the day's job if it got you there. `result`: what collect() returned. */
export function NewSheep({ result }) {
  const { joined, next, count, of, farm, rankUp, jobDone } = result
  const some = joined.length > 0
  const cheer = some || jobDone
  useEffect(() => {
    if (!cheer) return
    const t = setTimeout(sfx.joined, 2600) // after the night's own tune
    return () => clearTimeout(t)
  }, [cheer])
  const ribbon = (x) => (x.kind === 'sheep' ? 'New sheep!' : x.hidden === false ? 'Secret found!' : 'Badge unlocked!')
  return (
    <>
      {jobDone && (
        <Unlocked green ribbon="Goal done!" picture={<PixelIcon name="shamrock" />} title="You won a shamrock" delay={FIRST_MS}>
          {farm.job.text}
        </Unlocked>
      )}
      {joined.length > 3 ? (
        <div className="unlocked unlocked--many" style={{ '--delay': `${FIRST_MS + 250}ms` }}>
          <span className="unlocked__ribbon">{joined.length} unlocked!</span>
          <ul className="unlocked__all">
            {joined.map((x) => (
              <li key={x.id} title={x.feat}>
                <Picture item={x} />
                {x.name}
              </li>
            ))}
          </ul>
        </div>
      ) : (
        joined.map((x, i) => (
          <Unlocked key={x.id} ribbon={ribbon(x)} picture={<Picture item={x} />} title={x.kind === 'sheep' ? `${x.name} joined your flock` : `${x.name}${x.levels ? ` (${LEVELS[x.level - 1]})` : ''}`} delay={FIRST_MS + 250 * (i + 1)}>
            {/* (a badge with levels says what the next one takes) */}
            {x.levels && x.level < x.levels ? `Next level: ${x.feat}` : x.feat}
          </Unlocked>
        ))
      )}
      {rankUp && <RankBar rank={farm.rank} up />}
      {!some && next && (
        <div className="new-sheep">
          <Picture item={next} />
          <span>
            <strong>Next sheep: {next.name}</strong>
            <small>{next.feat}</small>
            {next.need > 1 && <Steps have={next.have} need={next.need} />}
          </span>
        </div>
      )}
      {some && (
        <p className="new-sheep__count">
          {count} of {of} collected. See them all in My sheep &amp; badges.
        </p>
      )}
    </>
  )
}

/** One kind: the ones you have first (each with a tick), then what's left to get. */
function Section({ title, items }) {
  const mine = items.filter((x) => x.owned)
  return (
    <>
      <h3>
        {title} <span className={`flock-book__tally${mine.length === items.length ? ' is-full' : ''}`}>{mine.length}/{items.length}</span>
      </h3>
      <ul>
        {[...mine, ...items.filter((x) => !x.owned)].map((x) => (
          <li key={x.id} className={x.owned ? 'is-owned' : ''}>
            {x.owned && <PixelIcon name="tick" />}
            <Picture item={x} />
            <strong>{x.name}</strong>
            {x.level > 0 && <span className={`badge-level badge--${LEVELS[x.level - 1]}`}>{LEVELS[x.level - 1]}</span>}
            <small>{x.level > 0 && x.level < x.levels ? `Next: ${x.feat}` : x.feat}</small>
            {x.need > 1 && x.have < x.need && (!x.owned || x.levels) && <Steps have={x.have} need={x.need} />}
          </li>
        ))}
      </ul>
    </>
  )
}

/** All of them. `flock`: myFlock(). */
export default function MyFlock({ flock, onClose }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  // (on the page itself, so it covers the corner buttons and the privacy line too)
  return createPortal(
    <div className="screen flock-book" onClick={onClose}>
      <section className="daily-card flock-book__card" role="dialog" aria-modal="true" aria-label="My sheep and badges" onClick={(e) => e.stopPropagation()}>
        <h2>My sheep &amp; badges</h2>
        <div className="flock-book__all">
          <span className="rank__bar">
            <span style={{ '--part': flock.count / flock.of }} />
          </span>
          {flock.count} of {flock.of} collected
        </div>
        <p className="flock-book__note">They live in the meadow on the title screen. Tap one to pet it!</p>
        <Section title="Sheep" items={flock.sheep} />
        <Section title="Badges" items={flock.badges} />
        <Section title="Theme days" items={flock.themes} />
        <Section title="Secrets" items={flock.secrets} />
        <button type="button" className="big-button" onClick={onClose}>
          Done
        </button>
      </section>
    </div>,
    document.body,
  )
}
