// Your rank as a shepherd. Every point you score counts toward the next one,
// and each rank brings something to your farm: the meadow on the title screen
// (drawn by scene/farm.js, in this order). It never changes a score.
export const RANKS = [
  { from: 0, name: 'Farmhand', icon: 'wool', gift: 'a meadow of your own' },
  { from: 300, name: 'Wool Gatherer', icon: 'dog', gift: 'your sheepdog in the meadow' },
  { from: 1500, name: 'Drover', icon: 'signpost', gift: 'the shepherd’s home, done up' },
  { from: 4000, name: 'Shepherd', icon: 'crook', gift: 'a field of shamrocks' },
  { from: 8000, name: 'Head Shepherd', icon: 'ram', gift: 'a high cross' },
  { from: 15000, name: 'Clan Chief', icon: 'tower', gift: 'a rainbow' },
  { from: 30000, name: 'High King of the Flock', icon: 'harp', gift: 'a golden ram' },
]
export const JOB_WORTH = 100 // a shamrock (jobs.js)
export const PARTY_WORTH = 200 // a finished game with friends

/** { level (1-7), name, icon, gift, score, next: { name, gift, left } or null, part: 0-1 of the way there } */
export function rankOf(score) {
  const i = RANKS.findLastIndex((r) => score >= r.from)
  const next = RANKS[i + 1]
  return {
    ...RANKS[i],
    level: i + 1,
    score,
    next: next ? { name: next.name, gift: next.gift, left: next.from - score } : null,
    part: next ? (score - RANKS[i].from) / (next.from - RANKS[i].from) : 1,
  }
}
