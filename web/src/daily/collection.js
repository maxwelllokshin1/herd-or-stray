// My flock: the sheep to collect, one for each colour (friends/puffs.js), and
// badges of a few kinds:
//   levels   keep doing something (bronze, silver, gold)
//   themes   a good score on each day's theme
//   secrets  only a "?" until you've done it
// All kept on this device only (localStorage): myFlock, { id: the night it was
// won }, and myStats, the counts so far. None of it changes a score, and
// friends mode lets everyone pick any colour. The same counts give your rank
// (ranks.js) and how far along the day's job is (jobs.js).
import { SHEEP_COLORS } from '../friends/puffs'
import { climateNow } from '../scene/climate'
import { dailyScores } from './best'
import { jobOn } from './jobs'
import { JOB_WORTH, PARTY_WORTH, rankOf } from './ranks'
import { streakOf } from './streak'
import { THEMES, gameToday, weekdayOf } from './themes'
import { MAX_POINTS } from './titles'

const KEY = 'myFlock'
const STATS = 'myStats'
const got120 = (label) => (n) => !!n.questions?.some((q) => q.label === label && q.points >= MAX_POINTS)
const BIG = 500 // a big score for one game
const cardPoints = (questions = []) => Object.values(questions.reduce((all, q) => ({ ...all, [q.card]: (all[q.card] ?? 0) + (q.points ?? 0) }), {}))

// Easiest first (the summary shows the first one you don't have as "next").
// `won(night)`: did this night earn it; or `have(history)` out of `need`, for the
// ones that take a few days.
const SHEEP = [
  { color: 'white', feat: 'Finish a daily', won: (n) => n.mode === 'daily' },
  { color: 'grey', feat: 'Finish an Unlimited round', won: (n) => n.mode === 'unlimited' },
  { color: 'pink', feat: 'Get 120 on a Herd side', won: got120('herd') },
  { color: 'charcoal', feat: 'Get 120 on a Stray side', won: got120('stray') },
  { color: 'cream', feat: 'Play 3 days in a row', have: (h) => h.run, need: 3 },
  { color: 'lilac', feat: 'Finish a game with friends', won: (n) => n.mode === 'party' },
  { color: 'mint', feat: 'Get 60 or more on every side in one game', won: (n) => n.questions?.length > 0 && n.questions.every((q) => q.points >= 60) },
  { color: 'sky', feat: 'Do a perfect flip: 240 on one card', won: (n) => cardPoints(n.questions).some((p) => p >= 2 * MAX_POINTS) },
  { color: 'butter', feat: 'Win a game with friends', won: (n) => n.mode === 'party' && n.winner },
  { color: 'berry', feat: 'Play 7 days in a row', have: (h) => h.run, need: 7 },
  { color: 'peach', feat: 'Play a daily on every day of the week', have: (h) => h.weekdays, need: 7 },
  { color: 'cocoa', feat: 'Score 500 or more in one game', won: (n) => n.mode !== 'party' && n.total >= BIG },
  { color: 'clover', feat: 'Finish 5 daily goals', have: (h) => h.shamrocks, need: 5 },
  { color: 'atlantic', feat: 'Finish 10 dailies', have: (h) => h.dailies, need: 10 },
  { color: 'speckle', feat: 'Finish 10 Unlimited rounds', have: (h) => h.unlimited, need: 10 },
  { color: 'heather', feat: 'Get 120 on 10 Herd sides', have: (h) => h.herd, need: 10 },
  { color: 'jacob', feat: 'Get 120 on 10 Stray sides', have: (h) => h.stray, need: 10 },
  { color: 'tricolour', feat: 'Finish 5 games with friends', have: (h) => h.party, need: 5 },
  { color: 'raddle', feat: 'Finish 10 games without running out of time', have: (h) => h.awake, need: 10 },
  { color: 'turf', feat: 'Play 14 days in a row', have: (h) => h.run, need: 14 },
  { color: 'sunset', feat: 'Do 10 perfect flips', have: (h) => h.flips, need: 10 },
  { color: 'starry', feat: 'Score 600 or more in one game', won: (n) => n.mode !== 'party' && n.total >= 600 },
  { color: 'rainbow', feat: 'Win all 7 theme day badges', have: (h) => h.themeWins, need: 7 },
  { color: 'gold', feat: 'Collect 20 other sheep', have: (h) => h.flock, need: 20 },
]

const BADGES = [
  // { pic: { sticker } or { icon }, count: the stat it follows, levels, about }
  { id: 'dailies', name: 'Good Shepherd', pic: { icon: 'crook' }, count: 'dailies', levels: [5, 30, 100], about: 'dailies finished' },
  { id: 'streak', name: 'Fire Keeper', pic: { icon: 'turf' }, count: 'run', levels: [14, 30, 100], about: 'days in a row' },
  { id: 'herd', name: 'Herd Mind', pic: { sticker: 'sheep' }, count: 'herd', levels: [5, 25, 100], about: 'Herd sides at 120' },
  { id: 'stray', name: 'Lone Wolf', pic: { sticker: 'wolf' }, count: 'stray', levels: [5, 25, 100], about: 'Stray sides at 120' },
  { id: 'flips', name: 'Fence Hopper', pic: { icon: 'ram' }, count: 'flips', levels: [3, 15, 50], about: 'perfect flips' },
  { id: 'points', name: 'Wool Baron', pic: { icon: 'wool' }, count: 'points', levels: [5000, 25000, 100000], about: 'points in all' },
  { id: 'nights', name: 'Night Walker', pic: { sticker: 'paws' }, count: 'unlimited', levels: [5, 25, 100], about: 'Unlimited rounds' },
  { id: 'party', name: 'Fair Day Regular', pic: { icon: 'harp' }, count: 'party', levels: [3, 15, 50], about: 'games with friends' },
  { id: 'wins', name: 'Top of the Flock', pic: { sticker: 'crown' }, count: 'wins', levels: [3, 10, 30], about: 'wins with friends' },
  { id: 'jobs', name: 'Luck of the Irish', pic: { icon: 'shamrock' }, count: 'shamrocks', levels: [3, 15, 50], about: 'daily goals done' },
  { id: 'answers', name: 'Town Crier', pic: { icon: 'bell' }, count: 'answers', levels: [50, 250, 1000], about: 'answers given' },
  { id: 'awake', name: 'Eyes Open', pic: { icon: 'dog' }, count: 'awake', levels: [5, 25, 100], about: 'games without running out of time' },
  { id: 'big', name: 'Full Fleece', pic: { icon: 'pot' }, count: 'big', levels: [3, 15, 50], about: `games at ${BIG} or more` },
  { id: 'prizes', name: 'Show Champion', pic: { icon: 'horseshoe' }, count: 'prizes', levels: [3, 10, 30], about: 'awards with friends' },
  { id: 'flock', name: 'Flock Master', pic: { icon: 'signpost' }, count: 'flock', levels: [6, 12, 23], about: 'sheep collected' },
]
const THEME_SCORE = 400

const SECRETS = [
  { id: 'asleep', name: 'Heavy Sleeper', pic: { sticker: 'z' }, about: 'Ran out of time on both sides of a card', won: (n) => cardsWhere(n, (sides) => sides.length > 1 && sides.every((q) => q.timedOut)) },
  { id: 'flop', name: 'Belly Flopper', pic: { sticker: 'log' }, about: 'Got 30 on both sides of a card', won: (n) => cardsWhere(n, (sides) => sides.length > 1 && sides.every((q) => q.points === 30)) },
  { id: 'twoface', name: 'Two of a Ewe', pic: { sticker: 'grass' }, about: 'Said the same thing on both sides', won: (n) => cardsWhere(n, (sides) => sides.length > 1 && sides[0].answer && sides[0].answer === sides[1].answer) },
  { id: 'clash', name: 'Great Minds', pic: { sticker: 'sheep' }, about: 'Clashed with a friend on a Stray side', won: (n) => !!n.clashed },
  { id: 'evenhand', name: 'Straight Furrow', pic: { icon: 'signpost' }, about: 'Got the same points on every side in one game', won: (n) => n.questions?.length > 2 && n.questions[0].points > 0 && n.questions.every((q) => q.points === n.questions[0].points) },
  { id: 'wind', name: 'Second Wind', pic: { icon: 'star' }, about: 'Got 30 on a Herd side, then 120 on its Stray side', won: (n) => cardsWhere(n, (sides) => sides.some((q) => q.label === 'herd' && q.points === 30) && sides.some((q) => q.label === 'stray' && q.points >= MAX_POINTS)) },
  { id: 'short', name: 'Short and Sweet', pic: { icon: 'crook' }, about: 'Got 120 with an answer of 3 letters or fewer', won: (n) => !!n.questions?.some((q) => q.points >= MAX_POINTS && q.answer && q.answer.length <= 3) },
  { id: 'soft', name: 'A Soft Day', pic: { icon: 'rain' }, about: 'Finished a game while it rained in Ireland', won: () => ['rain', 'storm'].includes(climateNow().sky) },
  { id: 'dawn', name: 'Up With the Lark', pic: { icon: 'sun' }, about: 'Finished a game between 5 and 8 in the morning', won: () => hourNow() >= 5 && hourNow() < 8 },
  { id: 'midnight', name: 'Midnight Baa', pic: { icon: 'moon' }, about: 'Finished a game between midnight and 4', won: () => hourNow() < 4 },
  { id: 'photo', name: 'Photo Finish', pic: { sticker: 'crown' }, about: 'Won a game with friends by 30 points or less', won: (n) => !!n.winner && n.margin > 0 && n.margin <= 30 },
]
const hourNow = () => new Date().getHours()
function cardsWhere(night, fits) {
  const cards = [...new Set((night.questions ?? []).map((q) => q.card))]
  return cards.some((c) => fits(night.questions.filter((q) => q.card === c)))
}

function read(key) {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? '{}')
    return saved && typeof saved === 'object' ? saved : {}
  } catch {
    return {}
  }
}

// The saved counts. Dailies from before there were any counts still give their
// points (once: `early`), so an old best daily is part of your rank too.
function savedStats(tonight) {
  const s = read(STATS)
  if (s.early) return s
  const earlier = Object.entries(dailyScores()).filter(([day]) => `daily:${day}` !== tonight)
  return { ...s, early: true, points: Math.max(s.points ?? 0, earlier.reduce((sum, [, d]) => sum + (d.total ?? 0), 0)) }
}

// the counts everything goes by: the saved ones, and what the daily scores say
function statsNow(tonight) {
  const scores = dailyScores()
  if (tonight) scores[tonight.day] = tonight
  const days = Object.keys(scores)
  const saved = savedStats()
  const themes = new Set(days.filter((d) => scores[d].total / (scores[d].max ?? 500) >= THEME_SCORE / 720).map(weekdayOf))
  return { ...saved, dailies: days.length, run: Math.max(streakOf(days, gameToday()).best, saved.run ?? 0), weekdays: new Set(days.map(weekdayOf)).size, themes }
}

// a finished night, added to the counts (once: `seen` remembers the last ones)
function addNight(night, info) {
  const s = savedStats(night)
  const seen = Array.isArray(s.seen) ? s.seen : []
  if (seen.includes(night)) return
  const before = rankOf(rankPoints(s)).level
  const add = (key, n) => (s[key] = (s[key] ?? 0) + n)
  const top = (label) => (info.questions ?? []).filter((q) => q.label === label && q.points >= MAX_POINTS).length
  add('herd', top('herd'))
  add('stray', top('stray'))
  add('flips', cardPoints(info.questions).filter((p) => p >= 2 * MAX_POINTS).length)
  if (info.mode !== 'party') add('points', info.total ?? 0)
  if (info.questions?.length) {
    const said = info.questions.filter((q) => q.answer && !q.timedOut).length
    add('answers', said)
    if (said === info.questions.length) add('awake', 1)
    if (info.total >= BIG) add('big', 1)
  }
  add('prizes', info.prizes ?? 0)
  if (info.mode === 'unlimited') add('unlimited', 1)
  if (info.mode === 'party') add('party', 1)
  if (info.winner) add('wins', 1)
  // the day's job: a shamrock once it's done
  const today = gameToday()
  const job = jobOn(today)
  if (s.job?.day !== today) s.job = { day: today, have: 0 }
  s.job.have += job.count(info)
  if (s.job.have >= job.need && !s.job.night) {
    s.job.night = night
    add('shamrocks', 1)
  }
  if (rankOf(rankPoints(s)).level > before) s.rankNight = night
  s.run = Math.max(s.run ?? 0, info.streak?.best ?? 0) // (the server remembers further back)
  s.seen = [...seen, night].slice(-60)
  localStorage.setItem(STATS, JSON.stringify(s))
}

// what counts toward your rank: every point, and a bit for jobs and party games
const rankPoints = (s) => (s.points ?? 0) + JOB_WORTH * (s.shamrocks ?? 0) + PARTY_WORTH * (s.party ?? 0)

/**
 * Your farm right now: { rank (see rankOf), job: { text, have, need, done },
 * streak (see streakOf), today: today's daily score or null, dailies }.
 */
export function myFarm() {
  const s = savedStats()
  const scores = dailyScores()
  const today = gameToday()
  const { text, need } = jobOn(today)
  const have = s.job?.day === today ? Math.min(s.job.have, need) : 0
  return {
    rank: rankOf(rankPoints(s)),
    job: { text, need, have, done: have >= need },
    streak: streakOf(Object.keys(scores), today),
    today: scores[today] ?? null,
    dailies: Object.keys(scores).length,
  }
}

const short = (n) => (n >= 1000 ? `${n / 1000}k` : n)

// the counts that go by what's been won already
const flockCounts = (mine) => ({
  flock: SHEEP.filter((s) => s.color !== 'gold' && s.color in mine).length,
  themeWins: THEMES.filter((t) => `theme-${t.id}` in mine).length,
})

/** Everything there is: { sheep, badges, themes, secrets }, each a list of { id, name, feat, owned, ... }. */
function everything(mine, counts) {
  const stats = { ...counts, ...flockCounts(mine) }
  const sheep = SHEEP.map((s) => ({
    id: s.color,
    kind: 'sheep',
    color: s.color,
    name: SHEEP_COLORS[s.color].name,
    feat: s.feat,
    owned: s.color in mine,
    ...(s.need && { have: Math.min(s.have(stats) ?? 0, s.need), need: s.need }),
  }))
  const badges = BADGES.map((b) => {
    const level = b.levels.filter((_, i) => `${b.id}-${i + 1}` in mine).length
    const need = b.levels[Math.min(level, b.levels.length - 1)]
    return { id: b.id, kind: 'badge', pic: b.pic, name: b.name, level, levels: b.levels.length, feat: `${short(need)} ${b.about}`, owned: level > 0, have: Math.min(stats[b.count] ?? 0, need), need }
  })
  const themes = THEMES.map((t) => ({ id: `theme-${t.id}`, kind: 'badge', pic: { icon: t.icon }, name: t.name, feat: `Score ${THEME_SCORE} on its daily`, owned: `theme-${t.id}` in mine }))
  const secrets = SECRETS.map((s) => {
    const owned = `secret-${s.id}` in mine
    return { id: `secret-${s.id}`, kind: 'badge', pic: s.pic, name: owned ? s.name : '???', feat: owned ? s.about : 'A secret', owned, hidden: !owned }
  })
  const all = [...sheep, ...badges, ...themes, ...secrets]
  return { sheep, badges, themes, secrets, count: all.reduce((n, x) => n + (x.level ?? (x.owned ? 1 : 0)), 0), of: all.reduce((n, x) => n + (x.levels ?? 1), 0) }
}

export const myFlock = () => everything(read(KEY), statsNow())

/**
 * A finished night (`night`: an id for it): saves the sheep and badges it won.
 * Returns { joined: [what it won], next: a sheep or null, count, of, farm,
 * rankUp, jobDone }. Asking
 * again about the same night gives the same answer.
 *   info  { mode: daily | unlimited | party, questions, total, max, streak, winner, margin (won by), prizes (awards), clashed }
 */
export function collect(night, info) {
  addNight(night, info)
  const mine = read(KEY)
  // (tonight's daily score may not be saved yet)
  const stats = statsNow(info.mode === 'daily' ? { day: night.slice('daily:'.length), total: info.total, max: info.max } : null)
  const win = (id, won) => {
    if (won && !(id in mine)) mine[id] = night
  }
  THEMES.forEach((t, weekday) => win(`theme-${t.id}`, stats.themes.has(weekday)))
  // (counted again for each: the golden one goes by the others)
  for (const s of SHEEP) win(s.color, s.need ? (s.have({ ...stats, ...flockCounts(mine) }) ?? 0) >= s.need : s.won(info))
  Object.assign(stats, flockCounts(mine))
  for (const b of BADGES) b.levels.forEach((need, i) => win(`${b.id}-${i + 1}`, (stats[b.count] ?? 0) >= need))
  for (const s of SECRETS) win(`secret-${s.id}`, s.won(info))
  localStorage.setItem(KEY, JSON.stringify(mine))
  const all = everything(mine, stats)
  const tonight = (x) => (x.levels ? BADGES.find((b) => b.id === x.id).levels.some((_, i) => mine[`${x.id}-${i + 1}`] === night) : mine[x.id] === night)
  return {
    joined: [...all.sheep, ...all.badges, ...all.themes, ...all.secrets].filter(tonight),
    next: all.sheep.find((s) => !s.owned) ?? null,
    count: all.count,
    of: all.of,
    farm: myFarm(),
    rankUp: read(STATS).rankNight === night,
    jobDone: read(STATS).job?.night === night,
  }
}
