// The title you earn for each answer and for the whole night, and the score
// you can copy or share.
//
// An answer scores 1 to 100 (see api scoring.js); a night is out of 100 x the
// number of questions.
//
// Emojis only ever go in the copied / shared text, never on screen.

const TITLES = {
  // Herd: you want the answer everyone gave
  herd: [
    [90, 'Sheep King'],
    [60, 'Good Ewe'],
    [30, 'Lost Lamb'],
    [1, 'Baa-thetic'],
  ],
  // Stray: you want the answer nobody gave
  stray: [
    [90, 'Big Bad Wolf'],
    [60, 'Sly Wolf'],
    [30, 'Wolf Pup'],
    [1, 'Sheepish'],
  ],
}
const ASLEEP = 'Fell Asleep' // time ran out: 0

/** The title for a locked question. */
export function titleFor(q) {
  if (q.timedOut || !q.points) return ASLEEP
  return TITLES[q.label].find(([min]) => q.points >= min)[1]
}

export const maxOf = (daily) => 100 * daily.questions.length

// the whole night, by its share of the most it could score
const RANKS = [
  [90, 'Big Bad Wolf'],
  [70, 'Fat Wolf'],
  [50, 'Hungry Wolf'],
  [30, 'Wolf Pup'],
  [0, 'More Sheep Than Wolf'],
]

/** The wolf you turned out to be, for a night's total. */
export function rankFor(daily) {
  const percent = (daily.total / maxOf(daily)) * 100
  return RANKS.find(([min]) => percent >= min)[1]
}

// Daily #1 was this day; every day after it is the next number
const FIRST_DAILY = '2026-12-16'
export const dailyNumber = (day) => Math.round((Date.parse(`${day}T12:00:00Z`) - Date.parse(`${FIRST_DAILY}T12:00:00Z`)) / 86400000) + 1

/** "Daily #2", or "Night 1 of 3" in an unlimited game. */
export function nightName({ daily, game }) {
  if (!game) return daily.mode === 'unlimited' ? 'Unlimited' : `Daily #${dailyNumber(daily.day)}`
  return game.nights ? `Night ${game.night} of ${game.nights}` : `Night ${game.night}`
}

// ---- the copied / shared score (the only place emojis appear) ----
//
//  Herd   🐏 90+, 🐑 67+, 🌱 34+, 🪵 below that
//  Stray  🐺 67+, 🐾 34+, 💤 below that
function emojiFor(q) {
  const score = q.points ?? 0
  if (q.label === 'herd') return score >= 90 ? '🐏' : score >= 67 ? '🐑' : score >= 34 ? '🌱' : '🪵'
  return score >= 67 ? '🐺' : score >= 34 ? '🐾' : '💤'
}

/** The score as text to paste anywhere. */
export function shareText({ daily, scene, game }) {
  const questions = [...daily.questions].sort((a, b) => a.number - b.number)
  const { herd, eaten } = scene.target
  return [
    `Herd or Strayed 🐑${game || daily.mode === 'unlimited' ? ` ${nightName({ daily, game })}` : `#${dailyNumber(daily.day)}`}`,
    questions.map(emojiFor).join(''),
    `${eaten} of ${herd} eaten`,
    window.location.origin,
  ].join('\n')
}
