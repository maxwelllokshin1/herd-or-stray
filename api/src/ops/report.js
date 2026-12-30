// The daily Discord report. deploy/diagnose.sh runs it every morning on the
// server (cron), handing over what only the server itself knows (is the site
// reachable, the last backup, disk and memory) as environment variables:
//   GAME_UP=1|0  BACKUP_AT=<unix seconds>  BACKUP_SIZE=3.1M  DISK_PCT=41  MEM_FREE_PCT=63
// Try it locally:  npm run daily -- diagnose        (prints it)
//                  npm run daily -- diagnose --send (posts it to Discord)
import { pool } from '../db.js'
import { DAILY_TZ, addDays, gameDay } from '../daily/clock.js'
import { PLAN_AHEAD_DAYS, PROMPTS_PER_DAY, bothWaysBank } from '../daily/content.js'
import { dayLabel, learnedLines, n, plain } from './format.js'
import { rejectRates } from './rejects.js'

const SHOW_ERRORS = 8

const clock = (ms) =>
  new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: DAILY_TZ }).replace(' ', '').toLowerCase()

/** Everything the report needs, from the database plus the server facts in env. */
export async function gatherReport(env = process.env, now = new Date()) {
  const today = gameDay(now)
  const yesterday = addDays(today, -1)
  const q = (sql, args) => pool.query(sql, args).then((r) => r.rows)

  const [todayRow] = await q('SELECT status FROM dailies WHERE day = $1', [today])
  const [{ planned }] = await q('SELECT count(*)::int AS planned FROM dailies WHERE day > $1 AND day <= $2', [
    today,
    addDays(today, PLAN_AHEAD_DAYS),
  ])
  const repeats = await q(
    `SELECT DISTINCT ON (dp.day, dp.prompt_id) dp.day, p.text, (SELECT max(e.day) FROM daily_prompts e WHERE e.prompt_id = dp.prompt_id AND e.day < dp.day) AS last
     FROM daily_prompts dp JOIN prompts p ON p.id = dp.prompt_id
     WHERE dp.day >= $1 AND EXISTS (SELECT 1 FROM daily_prompts e WHERE e.prompt_id = dp.prompt_id AND e.day < dp.day)
     ORDER BY dp.day, dp.prompt_id, dp.position`,
    [today],
  )
  const [stats] = await q(
    `SELECT
       (SELECT count(DISTINCT player_id)::int FROM (
          SELECT player_id FROM plays WHERE day = $1 AND NOT preview
          UNION SELECT player_id FROM unlimited_rounds WHERE (created_at AT TIME ZONE $2)::date = $1) x) AS players,
       (SELECT count(*)::int FROM play_answers pa JOIN plays p ON p.id = pa.play_id
        WHERE p.day = $1 AND NOT p.preview AND pa.answer_id IS NOT NULL) AS answers,
       (SELECT count(*)::int FROM unlimited_rounds WHERE (created_at AT TIME ZONE $2)::date = $1) AS rounds`,
    [yesterday, DAILY_TZ],
  )
  const learned = await q(
    `SELECT a.prompt_id, p.text, a.name, a.learned_players AS players
     FROM answers a JOIN prompts p ON p.id = a.prompt_id
     WHERE a.source = 'learned' AND a.learned_at > $1::timestamptz - interval '24 hours'
       AND a.learned_players IS NOT NULL -- (null: you added it on the stats page)
     ORDER BY a.learned_at`,
    [now],
  )
  // questions that work both ways (and are loaded) and have never been a daily up to today
  const bank = await bothWaysBank()
  const used = new Set((await q('SELECT DISTINCT prompt_id FROM daily_prompts WHERE day <= $1', [today])).map((r) => r.prompt_id))
  const loaded = (await q('SELECT id FROM prompts')).map((r) => r.id)
  const unused = loaded.filter((id) => bank.has(id) && !used.has(id)).length

  const errors = await q(
    `SELECT kind, place, hint, count(*)::int AS times, max(message) AS message
     FROM server_errors WHERE at > $1::timestamptz - interval '24 hours'
     GROUP BY kind, place, hint ORDER BY times DESC`,
    [now],
  )
  await pool.query(`DELETE FROM server_errors WHERE at < now() - interval '30 days'`)

  const num = (v) => (v === undefined || v === '' ? null : Number(v))
  return {
    today,
    gameUp: env.GAME_UP === undefined ? true : env.GAME_UP === '1',
    site: env.SITE_DOMAIN ? `https://${env.SITE_DOMAIN}` : 'the site',
    todayStatus: todayRow?.status ?? 'not planned',
    planned,
    planAhead: PLAN_AHEAD_DAYS,
    repeats,
    stats,
    learned,
    rejects: await rejectRates(),
    unused,
    server: {
      backupAt: num(env.BACKUP_AT) && num(env.BACKUP_AT) * 1000,
      backupSize: env.BACKUP_SIZE || null,
      disk: num(env.DISK_PCT),
      memFree: num(env.MEM_FREE_PCT),
      known: env.DISK_PCT !== undefined,
    },
    nextReportAt: num(env.NEXT_REPORT_AT) && num(env.NEXT_REPORT_AT) * 1000, // from the cron line, via diagnose.sh
    errors,
    now: now.getTime(),
  }
}

/** The message, in the format you asked for. Pure, so it's unit tested. */
export function formatReport(r) {
  const mark = r.gameUp ? '✅' : '🔴'
  const out = [`${mark} **Herd or Stray: ${dayLabel(r.today)}** ${mark}`]

  if (!r.gameUp) out.push(`- 🔴 The game isn't reachable at ${r.site}`)
  if (r.todayStatus !== 'live') out.push(`- 🔴 Today's daily isn't live (${r.todayStatus})`)
  if (r.planned < r.planAhead) out.push(`- ⚠️ Only ${r.planned} of the next ${r.planAhead} days are planned`)
  if (!r.repeats.length) out.push('- No repeating questions')
  for (const x of r.repeats) {
    out.push(`- ⚠️ REPEATING QUESTION INCOMING | ${dayLabel(x.day)} | ${plain(x.text)} (last ran ${dayLabel(x.last)})`)
  }
  out.push(`- ${n(r.stats.players)} played yesterday`, `- ${n(r.stats.answers)} daily answers`, `- ${n(r.stats.rounds)} unlimited rounds`, '')

  if (!r.learned.length) out.push('🧠 No new answers learned')
  else {
    out.push(`🧠 Learned ${r.learned.length} answer${r.learned.length === 1 ? '' : 's'}:`, ...learnedLines(r.learned))
  }
  if (r.rejects?.good) {
    const pct = (x) => `${(x * 100).toFixed(1)}%`
    const w = r.rejects.worst[0]
    out.push(`🎯 Good guesses refused: ${pct(r.rejects.rate)} in ${r.rejects.days} days | worst: ${plain(w.question)} ${pct(w.rate)}`)
  }
  out.push('')

  const s = r.server
  if (!s.known) out.push('💾 Server facts only come from deploy/diagnose.sh on the server')
  else {
    const parts = []
    if (!s.backupAt) parts.push('🔴 no backup found')
    else {
      const hours = (r.now - s.backupAt) / 3_600_000
      const when = hours < 24 ? clock(s.backupAt) : `${dayLabel(new Date(s.backupAt).toISOString().slice(0, 10))} ${clock(s.backupAt)}`
      parts.push(`${hours > 26 ? '🔴 last backup ' : 'Backup '}${when}${s.backupSize ? `, ${s.backupSize}` : ''}`)
    }
    parts.push(`${s.disk >= 90 ? '🔴 ' : s.disk >= 80 ? '⚠️ ' : ''}disk ${s.disk}% used`)
    parts.push(s.memFree === null ? 'memory ?' : s.memFree < 15 ? `⚠️ memory low (${s.memFree}% free)` : 'memory OK')
    out.push(`💾 ${parts.join(' · ')}`)
  }
  out.push('')

  const days = Math.floor(r.unused / PROMPTS_PER_DAY)
  const icon = days < 10 ? '🔴' : days < 50 ? '⚠️' : '✅'
  out.push(`${icon} Questions never used: ${n(r.unused)} (~${n(days)} days left)`)

  if (r.errors.length) {
    const total = r.errors.reduce((t, e) => t + e.times, 0)
    out.push('', `⚠️ Errors in the last 24h: ${n(total)}`)
    for (const e of r.errors.slice(0, SHOW_ERRORS)) {
      out.push(`- ${plain(e.kind)}${e.times > 1 ? ` ×${e.times}` : ''} | ${plain(e.place)} | \`${e.hint.replace(/`/g, "'")}\``)
    }
    if (r.errors.length > SHOW_ERRORS) out.push(`…and ${r.errors.length - SHOW_ERRORS} more kinds`)
  }

  if (r.nextReportAt > r.now) out.push('', `🕘 Next report: ${when(r.nextReportAt)} (in ${until(r.nextReportAt - r.now)})`)
  return out.join('\n')
}

// "Dec 19, 9:00am EST", in the daily's time zone
function when(ms) {
  const zone = new Intl.DateTimeFormat('en-US', { timeZone: DAILY_TZ, timeZoneName: 'short' })
    .formatToParts(ms)
    .find((p) => p.type === 'timeZoneName').value
  const day = new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: DAILY_TZ })
  return `${day}, ${clock(ms)} ${zone}`
}

// "23h 59m", "45m"
function until(ms) {
  const minutes = Math.max(1, Math.round(ms / 60_000))
  const h = Math.floor(minutes / 60)
  return h ? `${h}h ${minutes % 60}m` : `${minutes}m`
}
