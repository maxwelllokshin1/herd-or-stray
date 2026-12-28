// The title you earn for each answer and for the whole night, and the score
// you can copy or share.
//
// An answer scores 0, 30, 60, 90 or 120 (see api scoring.js); a night is out of
// 120 x the number of questions (3 cards x 2 sides = 720).
//
// Each answer's title comes with a sticker (on screen, next to the title: see
// Sticker.jsx) and the matching emoji (in the copied / shared score). A
// perfect 120 gets the crown instead.

import { themeOf } from './themes'

export const MAX_POINTS = 120

//          from  title           sticker  emoji
const TITLES = {
  // Herd: you want the answer everyone gave
  herd: [
    [120, 'Sheep King', 'sheep', '🐏'],
    [90, 'Good Ewe', 'sheep', '🐑'],
    [60, 'Lost Lamb', 'grass', '🌱'],
    [1, 'Baa-thetic', 'log', '🪵'],
  ],
  // Stray: you want the answer nobody gave
  stray: [
    [120, 'Big Bad Wolf', 'wolf', '🐺'],
    [90, 'Sly Wolf', 'wolf', '🐺'],
    [60, 'Wolf Pup', 'paws', '🐾'],
    [1, 'Sheepish', 'z', '💤'],
  ],
}
const ASLEEP = [0, 'Fell Asleep', 'z', '💤'] // time ran out: 0
const FREE = [0, 'Freebie', 'grass', '🌱'] // the answer given away with the question: 0
const PERFECT = { sticker: 'crown', emoji: '👑' } // 120

function tierFor(q) {
  if (q.timedOut) return ASLEEP
  if (!q.points) return FREE
  return TITLES[q.label].find(([min]) => q.points >= min)
}

/** The title for a locked question. */
export const titleFor = (q) => tierFor(q)[1]

/** Its sticker and emoji: { sticker, emoji }. */
export function badgeFor(q) {
  if (q.points >= MAX_POINTS && !q.timedOut) return PERFECT
  const [, , sticker, emoji] = tierFor(q)
  return { sticker, emoji }
}

/** Why it scored what it did, in a few words. */
const WHY = {
  herd: { 120: 'The #1 answer!', 90: 'A top 3 answer', 60: 'A top 10 answer', 30: 'Not many people say that' },
  stray: { 120: 'Hardly anyone says that!', 90: 'Not many people say that', 60: 'A top 6 answer', 30: 'A top 3 answer' },
}
export const whyFor = (q) => (q.timedOut ? 'Time ran out' : q.points === 0 ? 'The free answer: 0 points' : (WHY[q.label][q.points] ?? ''))

/** What a whole card is called, by its points out of the most it could get. */
const FLIPS = [
  [100, 'Perfect flip!'],
  [75, 'Slick flip'],
  [50, 'Solid flip'],
  [25, 'Wobbly flip'],
  [0, 'Belly flop'],
]
export const flipName = (points, max) => FLIPS.find(([min]) => (points / max) * 100 >= min)[1]

export const maxOf = (daily) => MAX_POINTS * daily.questions.length

// the whole game, by its share of the most it could score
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

/** "Daily #2", or "Unlimited". */
export function nightName({ daily, game }) {
  return game || daily.mode === 'unlimited' ? 'Unlimited' : `Daily #${dailyNumber(daily.day)}`
}

// ---- the copied / shared score ----
//
//   Herd or Stray 🐑#11 · 🍕 Tasty Tuesday
//   🐑 120 90 60
//   🐺 30 120 90
//   510/720 · 🔥 3 days

const pctText = (share) => (share < 0.01 ? '<1%' : `${Math.round(share * 100)}%`)

/**
 * One line that makes a friend curious, without giving any answer away: your
 * rarest Stray answer ("Only 2% said what I said") or, failing that, your
 * most popular Herd one. Null if neither is worth a brag.
 */
export function hookLine(questions) {
  const answered = questions.filter((q) => !q.timedOut && q.points > 0 && q.share != null && q.answer)
  const rare = answered.filter((q) => q.label === 'stray' && q.share < 0.05).sort((a, b) => a.share - b.share)[0]
  if (rare) return `🐺 Only ${pctText(rare.share)} of players said what I said`
  const common = answered.filter((q) => q.label === 'herd' && q.share >= 0.15).sort((a, b) => b.share - a.share)[0]
  if (common) return `🐑 I thought like ${pctText(common.share)} of the herd`
  return null
}

/** The score as text to paste anywhere. */
export function shareText({ daily, game }) {
  const questions = [...daily.questions].sort((a, b) => a.number - b.number)
  const theme = game ? null : themeOf(daily.theme)
  const row = (label) => questions.filter((q) => q.label === label).map((q) => q.points ?? 0).join(' ')
  const streak = !game && daily.mode !== 'unlimited' && daily.streak?.current >= 2 ? ` · 🔥 ${daily.streak.current} days` : ''
  return [
    `Herd or Stray 🐑${game || daily.mode === 'unlimited' ? ` ${nightName({ daily, game })}` : `#${dailyNumber(daily.day)}`}${theme ? ` · ${theme.emoji} ${theme.name}` : ''}`,
    `🐑 ${row('herd')}`,
    `🐺 ${row('stray')}`,
    `${daily.total}/${maxOf(daily)}${streak}`,
    hookLine(questions),
    // (tagged, so the stats page can count the players shares bring in)
    `${window.location.origin}/?ref=share`,
  ]
    .filter(Boolean)
    .join('\n')
}
