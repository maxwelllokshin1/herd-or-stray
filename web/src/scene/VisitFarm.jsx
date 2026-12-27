// Out on your farm, crook in hand: the field (HerdField.jsx), how many are home
// so far, and how you did. Each round has one more stray, and from the second a
// wolf about. Your quickest times are kept on this device.
import { useCallback, useEffect, useState } from 'react'
import PixelIcon from '../components/PixelIcon'
import { useDog } from './dogStore'
import { setFarm } from './farmStore'
import HerdField from './HerdField'
import { hillSheepUrl } from './sprites'
import './HerdField.css'

const KEY = 'herdBest' // { how many sheep: seconds }
function bestTimes() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    return saved && typeof saved === 'object' ? saved : {}
  } catch {
    return {}
  }
}
const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
const finger = () => window.matchMedia?.('(pointer: coarse)').matches ?? false

/** Shamrocks for a round, 1 to 3: a big flock and a wide field are given longer. */
function shamrocksFor({ seconds, of, width }) {
  const quick = 6 + of * 2.2 + width / 28
  return seconds <= quick ? 3 : seconds <= quick * 2 ? 2 : 1
}
const PRAISE = ['', 'Home before dark!', 'Good herding!', "You're a natural shepherd!"]

/** `rank`: from myFarm(). `sheep`: the colours you've won. */
export default function VisitFarm({ rank, sheep, onBack }) {
  const { name: dog } = useDog()
  const [round, setRound] = useState(1)
  const [count, setCount] = useState({ in: 0, of: 0 })
  const [staying, setStaying] = useState(false)
  const [done, setDone] = useState(null) // { seconds, best, record, shamrocks, chased }
  const onCount = useCallback((n, of) => {
    setCount({ in: n, of })
    if (n) return
    setDone(null)
    setStaying(false)
  }, [])
  const onDone = useCallback((night) => {
    const all = bestTimes()
    const before = all[night.of]
    const quickest = before == null || night.seconds < before
    if (quickest) localStorage.setItem(KEY, JSON.stringify({ ...all, [night.of]: night.seconds }))
    setDone({ ...night, best: quickest ? night.seconds : before, record: quickest && before != null, shamrocks: shamrocksFor(night) })
  }, [])

  useEffect(() => {
    setFarm({ visiting: true }) // the title's meadow can rest
    const onKey = (e) => e.key === 'Escape' && onBack()
    window.addEventListener('keydown', onKey)
    return () => {
      setFarm({ visiting: false })
      window.removeEventListener('keydown', onKey)
    }
  }, [onBack])

  const click = finger() ? 'Tap' : 'Click'
  const hint = staying
    ? `${dog} is staying put. Shoo the sheep with your crook, or ${click.toLowerCase()} ${dog} again to carry on.`
    : count.in > 1
      ? ''
      : round === 1
        ? `${finger() ? 'Drag' : 'Move'} your crook and ${dog} follows. ${click} ${dog} to say stay.`
        : round === 2
          ? `There's a wolf about! Send ${dog} to see him off.`
          : `${click} the grass and ${dog} barks.`
  return (
    <>
      <HerdField sheep={sheep} level={rank.level} round={round} onCount={onCount} onStay={setStaying} onDone={onDone} />
      <main className="screen screen--title visit">
        <section className="visit__bar">
          <h1>Round {round}</h1>
          <span className="visit__flock" role="img" aria-label={`${count.in} of ${count.of} in the fold`}>
            {Array.from({ length: count.of }, (_, i) => (
              <img key={i} src={hillSheepUrl()} alt="" className={i < count.in ? 'is-in' : ''} draggable="false" />
            ))}
          </span>
          <button type="button" onClick={onBack}>
            Back
          </button>
        </section>
        {done ? (
          <section className="visit__end">
            <h2>All home!</h2>
            <p className="visit__shamrocks" role="img" aria-label={`${done.shamrocks} of 3 shamrocks`}>
              {[1, 2, 3].map((n) => (
                <span key={n} className={n <= done.shamrocks ? 'is-won' : ''} style={{ '--n': n }}>
                  <PixelIcon name="shamrock" />
                </span>
              ))}
            </p>
            <p>{PRAISE[done.shamrocks]}</p>
            <p>
              {clock(done.seconds)} {done.record ? '· Your quickest yet!' : `· Quickest ${clock(done.best)}`}
              {done.chased > 0 && ` · ${done.chased} ${done.chased === 1 ? 'wolf' : 'wolves'} seen off`}
            </p>
            <button type="button" onClick={() => setRound((r) => r + 1)}>
              Next round
            </button>
          </section>
        ) : (
          <p className="visit__hint panel-text" aria-live="polite">
            {hint}
          </p>
        )}
      </main>
    </>
  )
}
