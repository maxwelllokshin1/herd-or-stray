// Daily streaks: how many days in a row a player has played the daily. A
// streak is still alive until the end of the day after the last play (so
// "12 days" shows the morning after, before you've played).
//
// Life happens, so the sheepdog minds the fire: one missed day in any 7 doesn't
// end a streak (it isn't counted either). `minded`: she did that yesterday.
// (the same rules are in web/src/daily/streak.js, for the title screen)
const DOG_EVERY = 7 // days

/** { current, best, minded } from the days a player played ('YYYY-MM-DD', any order). */
export function streakOf(days, today) {
  const num = (d) => Date.parse(`${d}T12:00:00Z`) / 86_400_000
  let best = 0
  let run = 0
  let last = -Infinity // the last day played
  let saved = -Infinity // the last day the dog covered
  // the dog can cover the one day between `last` and `d`
  const covers = (d) => d - last === 2 && last + 1 - saved >= DOG_EVERY
  for (const d of [...new Set(days)].map(num).sort((a, b) => a - b)) {
    if (d - last === 1) run++
    else if (covers(d)) {
      run++
      saved = d - 1
    } else {
      run = 1
      saved = -Infinity
    }
    best = Math.max(best, run)
    last = d
  }
  const now = num(today)
  const alive = now - last <= 1 || covers(now)
  return { current: alive ? run : 0, best, minded: alive && run > 0 && (saved === now - 1 || now - last === 2) }
}
