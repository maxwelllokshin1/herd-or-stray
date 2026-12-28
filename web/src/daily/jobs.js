// The day's job on the farm: one small thing to do, the same for everyone that
// day. Doing it wins a shamrock (worth JOB_WORTH points toward your rank).
// Any mode counts, so there's always a way to finish it after the daily.
//   count(night)  how much of it one finished night did
const sides = (label, points) => (n) => (n.questions ?? []).filter((q) => (!label || q.label === label) && q.points >= points).length
const JOBS = [
  { id: 'stray90', text: 'Score 90 or more on 2 Stray sides', need: 2, count: sides('stray', 90) },
  { id: 'nights', text: 'Finish 2 games of any kind', need: 2, count: () => 1 },
  { id: 'herd90', text: 'Score 90 or more on 3 Herd sides', need: 3, count: sides('herd', 90) },
  { id: 'unlimited', text: 'Finish an Unlimited round', need: 1, count: (n) => (n.mode === 'unlimited' ? 1 : 0) },
  { id: 'sixty', text: 'Score 60 or more on 5 sides', need: 5, count: sides(null, 60) },
  { id: 'crown', text: 'Win a crown: 120 on any side', need: 1, count: sides(null, 120) },
  { id: 'awake', text: 'Answer 10 sides before time runs out', need: 10, count: (n) => (n.questions ?? []).filter((q) => q.answer && !q.timedOut).length },
]

/** The job on a 'YYYY-MM-DD' day: a different one each day, all of them in turn. */
export const jobOn = (day) => JOBS[(((Math.round(Date.parse(`${day}T12:00:00Z`) / 86_400_000) * 3) % JOBS.length) + JOBS.length) % JOBS.length]
