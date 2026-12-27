// How your farm is coming along: your rank and how far the next one is
// (ranks.js), and the day's job (jobs.js). On the title's farm card and at the
// end of a night.
import PixelIcon from '../components/PixelIcon'
import './FarmProgress.css'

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

/** `job`: from myFarm(). */
export function JobLine({ job, just = false }) {
  return (
    <p className={`job${job.done ? ' is-done' : ''}${just ? ' daily-card__pop' : ''}`}>
      <PixelIcon name="shamrock" />
      <span>
        <strong>{job.done ? 'Job done! A shamrock for you' : "Today's job"}</strong>
        <small>
          {job.text}
          {!job.done && job.need > 1 && ` (${job.have}/${job.need})`}
        </small>
      </span>
    </p>
  )
}
