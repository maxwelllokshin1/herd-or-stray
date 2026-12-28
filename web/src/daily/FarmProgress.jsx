// How your farm is coming along: your rank and how far the next one is
// (ranks.js), and the day's job (jobs.js). On the title's farm card and at the
// end of a night.
import PixelIcon from '../components/PixelIcon'
import './FarmProgress.css'

const short = (x) => (x >= 1000 ? `${Math.floor(x / 100) / 10}k` : x)
const n = (x) => x.toLocaleString('en-US')

/** `rank`: from myFarm(). `up`: it was just reached. */
export function RankBar({ rank, up = false }) {
  return (
    <div className={`rank${up ? ' rank--up' : ''}`}>
      <span className="rank__name">
        <PixelIcon name={rank.icon} />
        {up ? `You're a ${rank.name} now!` : rank.name}
      </span>
      <span className="rank__bar" role="progressbar" aria-label="Way to the next rank" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(rank.part * 100)}>
        <span style={{ '--part': rank.part }} />
      </span>
      <small>{up ? `New on your farm: ${rank.gift}` : rank.next ? `${n(rank.next.left)} to ${rank.next.name}: ${rank.next.gift}` : `${n(rank.score)} points. The whole island is yours!`}</small>
    </div>
  )
}

/** The day's goal: an empty box and how far along it is, or a big green tick. `job`: from myFarm(). */
export function JobLine({ job }) {
  return (
    <div className={`job${job.done ? ' is-done' : ''}`}>
      {job.done ? <PixelIcon name="tick" /> : <span className="job__box" aria-hidden="true" />}
      <span>
        <strong>{job.done ? 'Goal done!' : "Today's goal"}</strong>
        <small>{job.text}</small>
        {!job.done && job.need > 1 && <Steps have={job.have} need={job.need} />}
      </span>
      {job.done && <PixelIcon name="shamrock" />}
    </div>
  )
}

/** How far along something is: a bar with the count next to it. */
export const Steps = ({ have, need }) => (
  <span className="steps">
    <span className="steps__bar">
      <span style={{ '--part': Math.min(1, have / need) }} />
    </span>
    {short(have)}/{short(need)}
  </span>
)

/** Something you've just done or won, so you can't miss it. `ribbon`: what kind of thing it is. */
export function Unlocked({ ribbon, picture, title, children, green = false, delay = 0 }) {
  return (
    <div className={`unlocked${green ? ' unlocked--green' : ''}`} style={{ '--delay': `${delay}ms` }}>
      <span className="unlocked__ribbon">{ribbon}</span>
      <span className="unlocked__picture">
        {picture}
        <PixelIcon name="tick" />
      </span>
      <span className="unlocked__text">
        <strong>{title}</strong>
        <small>{children}</small>
      </span>
    </div>
  )
}
