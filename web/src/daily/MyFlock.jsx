// The sheep and badges you collect (collection.js): the pop-up with all of them,
// and the box at the end of a night with what it won (or which sheep is next).
import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import * as sfx from '../audio/sfx'
import PixelIcon from '../components/PixelIcon'
import { JobLine, RankBar } from './FarmProgress'
import Puff from '../friends/Puff'
import Sticker from './Sticker'
import './MyFlock.css'

const LEVELS = ['bronze', 'silver', 'gold']
const progress = (x) => (x.need > 1 && x.have < x.need ? ` (${x.have}/${x.need})` : '')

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

/** The end of a night: what it won, your rank and the day's job. `result`: what collect() returned. */
export function NewSheep({ result }) {
  const { joined, next, count, of, farm, rankUp, jobDone } = result
  const some = joined.length > 0
  useEffect(() => {
    if (!some) return
    const t = setTimeout(sfx.joined, 2600) // after the night's own tune
    return () => clearTimeout(t)
  }, [some])
  const headline = (x) => (!some ? `Next sheep: ${x.name}` : x.kind === 'sheep' ? `${x.name} joined your flock!` : `New badge: ${x.name}${x.levels ? ` (${LEVELS[x.level - 1]})` : ''}`)
  return (
    <>
    {(some || next) && <div className={`new-sheep${some ? ' new-sheep--joined' : ''}`}>
      {joined.length > 2 ? (
        <>
          <strong>{joined.length} new for your flock!</strong>
          <p className="new-sheep__many">
            {joined.map((x) => (
              <Picture key={x.id} item={x} title={`${x.name}: ${x.feat}`} />
            ))}
          </p>
        </>
      ) : (
        (some ? joined : [next]).map((x) => (
          <p key={x.id}>
            <Picture item={x} />
            <span>
              <strong>{headline(x)}</strong>
              {/* (a badge with levels says what the next one takes) */}
              <small>
                {some && x.levels && x.level < x.levels ? `Next level: ${x.feat}` : x.feat}
                {!some && progress(x)}
              </small>
            </span>
          </p>
        ))
      )}
      <p className="new-sheep__count">
        My flock {count}/{of}
      </p>
    </div>}
    <RankBar rank={farm.rank} up={rankUp} />
    {(jobDone || !farm.job.done) && <JobLine job={farm.job} just={jobDone} />}
    </>
  )
}

function Section({ title, items }) {
  return (
    <>
      <h3>{title}</h3>
      <ul>
        {items.map((x) => (
          <li key={x.id} className={x.owned ? 'is-owned' : ''}>
            <Picture item={x} />
            <strong>{x.name}</strong>
            {x.levels && <span className="badge-level">{x.level ? LEVELS[x.level - 1] : 'no level yet'}</span>}
            <small>
              {x.feat}
              {(!x.owned || x.levels) && progress(x)}
            </small>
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
      <section className="daily-card flock-book__card" role="dialog" aria-modal="true" aria-label="My flock" onClick={(e) => e.stopPropagation()}>
        <h2>
          My flock {flock.count}/{flock.of}
        </h2>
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
