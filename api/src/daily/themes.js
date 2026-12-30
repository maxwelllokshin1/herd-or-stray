// The theme of each day of the week: which packs (friends/packs.js) its
// questions come from. How a theme looks (name, landscape) is in
// web/src/daily/themes.js, by the same ids.
import { packOf } from '../friends/packs.js'
import { crowdOf } from './scoring.js'

// Sunday first, like Date.getUTCDay()
const WEEK = [
  { id: 'sunday', packs: ['everyday'] },
  { id: 'monday', packs: ['everyday'] },
  { id: 'tuesday', packs: ['food'] },
  { id: 'wednesday', packs: ['animals'] },
  { id: 'thursday', packs: ['places'] },
  { id: 'friday', packs: ['fame'] },
  { id: 'saturday', packs: null }, // a bit of everything: each card from a different pack
]

/** The theme of a 'YYYY-MM-DD' day. */
export const themeFor = (day) => WEEK[new Date(`${day}T12:00:00Z`).getUTCDay()]

// The question already says which way to lean ("a popular drink", "an unusual
// pet"). "Famous" is fine: some painters are still far better known than others.
const LEANS =
  /\b(popular|common|unusual|rare|weird|strange|exotic|favou?rite|most|typical|classic|everyone|nobody|best(?! picture)|worst|first(?! lady))\b/i

/**
 * Whether a prompt can be asked both ways: it needs a clear most common answer,
 * and plenty of rare ones. Spelling questions ("a word that starts with...")
 * have no common answer to speak of, so they're left to friends mode.
 */
export function worksBothWays(prompt) {
  if (LEANS.test(prompt.text) || packOf(prompt.text) === 'words') return false
  const counts = prompt.answers.map((a) => a.count)
  const total = crowdOf(counts)
  const rare = counts.filter((n) => n / total < 0.01).length
  return counts.length >= 30 && Math.max(...counts) / total >= 0.05 && rare >= 8
}
