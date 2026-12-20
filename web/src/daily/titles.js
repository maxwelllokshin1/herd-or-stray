// The title you earn for each answer and for the whole night, and the score
// you can copy or share.
//
// An answer scores 1 to 100 (see api scoring.js); a night is out of 100 x the
// number of questions.
//
// Each answer's title comes with a sticker (on screen, next to the title: see
// Sticker.jsx) and the matching emoji (in the copied / shared score). A
// perfect 100 gets the crown instead.

//          from  title           sticker  emoji
const TITLES = {
  // Herd: you want the answer everyone gave
  herd: [
    [90, 'Sheep King', 'sheep', '🐏'],
    [60, 'Good Ewe', 'sheep', '🐑'],
    [30, 'Lost Lamb', 'grass', '🌱'],
    [1, 'Baa-thetic', 'log', '🪵'],
  ],
  // Stray: you want the answer nobody gave
  stray: [
    [90, 'Big Bad Wolf', 'wolf', '🐺'],
    [60, 'Sly Wolf', 'wolf', '🐺'],
    [30, 'Wolf Pup', 'paws', '🐾'],
    [1, 'Sheepish', 'z', '💤'],
  ],
}
const ASLEEP = [0, 'Fell Asleep', 'z', '💤'] // time ran out: 0
const PERFECT = { sticker: 'crown', emoji: '👑' } // 100

function tierFor(q) {
  if (q.timedOut || !q.points) return ASLEEP
  return TITLES[q.label].find(([min]) => q.points >= min)
}

/** The title for a locked question. */
export const titleFor = (q) => tierFor(q)[1]

/** Its sticker and emoji: { sticker, emoji }. */
export function badgeFor(q) {
  if (q.points >= 100 && !q.timedOut) return PERFECT
  const [, , sticker, emoji] = tierFor(q)
  return { sticker, emoji }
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
  return game.nights ? `Unlimited` : `Unlimited`
}

// ---- the copied / shared score ----
//
// Each answer as its score and emoji: "100👑 87🐏 45🌱 62🐺 0💤"

/** The score as text to paste anywhere. */
export function shareText({ daily, scene, game }) {
  const questions = [...daily.questions].sort((a, b) => a.number - b.number)
  const { herd, eaten, mode, end } = scene.target
  // Unlimited's walk: the flock so far, or the feast at the very end
  const outcome = mode === 'endless' && !end ? `A flock of ${herd} 🐑` : `${eaten} of ${herd} eaten`
  return [
    `Herd or Stray 🐑${game || daily.mode === 'unlimited' ? ` ${nightName({ daily, game })}` : `#${dailyNumber(daily.day)}`}`,
    questions.map((q) => `${q.timedOut ? 0 : (q.points ?? 0)}${badgeFor(q).emoji}`).join(' '),
    outcome,
    window.location.origin,
  ].join('\n')
}
