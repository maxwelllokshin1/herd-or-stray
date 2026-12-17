#!/usr/bin/env node
// Tools for making and running the daily. Run inside the api container:
//   docker compose exec api npm run daily -- <command>
//
//   suggest [n]     prompts that haven't run in the last 30 days (default 10)
//   check <day>     run the checks on content/dailies/<day>.json
//   load <day>...   load the prompt bank and schedule those days (must pass checks)
//   preview <day>   print the link to play a scheduled day on your phone
//   report <day>    after the day: misses, timeouts, and whether the next week is ready
//   tick            publish/close now instead of waiting for the minute timer
import { pool, withTx } from '../src/db.js'
import { addDays, gameDay, isDay } from '../src/daily/clock.js'
import {
  MANUAL_CHECKS,
  RECENT_DAYS,
  checkDaily,
  lastRunFor,
  readBank,
  runDays,
  scheduleDay,
  syncBank,
} from '../src/daily/content.js'
import { migrate } from '../src/setup.js'
import { tick } from '../src/daily/service.js'

const [cmd, ...args] = process.argv.slice(2)
const days = (list) => {
  for (const d of list) if (!isDay(d)) fail(`"${d}" is not a day (use YYYY-MM-DD)`)
  return list
}
function fail(msg) {
  console.error(msg)
  process.exit(1)
}

async function suggest(n = 10) {
  const bank = await readBank()
  const runs = await runDays(pool)
  const today = gameDay()
  const rows = bank
    .map((p) => {
      const ran = (runs.get(p.id) ?? []).sort()
      const last = ran.filter((d) => d <= addDays(today, 60)).at(-1)
      return { p, last }
    })
    .filter(({ last }) => !last || last < addDays(today, -RECENT_DAYS))
    .sort((a, b) => (a.last ?? '').localeCompare(b.last ?? ''))
    .slice(0, n)
  if (!rows.length) return console.log('Every prompt has run recently: add new ones to content/prompts.json')
  console.log(`Prompts not run in the last ${RECENT_DAYS} days (oldest first):\n`)
  for (const { p, last } of rows) {
    console.log(`  ${p.id.padEnd(16)} ${String(p.answers.length).padStart(3)} answers   last run: ${last ?? 'never'}`)
    console.log(`    ${p.text}`)
  }
}

async function check(day) {
  const bank = await readBank()
  const { daily, problems } = await checkDaily(day, { bank, lastRun: lastRunFor(day, await runDays(pool)) })
  if (daily) {
    const byId = new Map(bank.map((p) => [p.id, p]))
    console.log(`\n${day}\n`)
    for (const pick of daily.prompts ?? []) {
      const p = byId.get(pick.id)
      if (!p) continue
      const total = p.answers.reduce((s, a) => s + (a.count | 0), 0)
      console.log(`  [${pick.label.toUpperCase()}] ${p.text}`)
      const list = [...p.answers].sort((a, b) => b.count - a.count)
      console.log(`    ${list.map((a) => `${a.name} ${Math.round((a.count / total) * 100)}%`).join(', ')}\n`)
    }
  }
  console.log('Automatic checks:')
  if (problems.length) problems.forEach((p) => console.log(`  ✗ ${p}`))
  else {
    console.log('  ✓ 5 prompts, at least 2 Herd and 2 Stray, none run recently')
    console.log('  ✓ every answer has a starting count of at least 1')
    console.log('  ✓ no spelling points to two different answers')
    console.log('  ✓ no blocked words')
  }
  console.log('\nCheck these yourself:')
  MANUAL_CHECKS.forEach((m) => console.log(`  [ ] ${m}`))
  return problems.length === 0
}

async function load(list) {
  const bank = await readBank()
  await withTx(async (c) => {
    await syncBank(c, bank)
    const runs = await runDays(c)
    for (const day of list) {
      const { daily, problems } = await checkDaily(day, { bank, lastRun: lastRunFor(day, runs) })
      if (problems.length) throw new Error(`${day} fails its checks (run: npm run daily -- check ${day})`)
      const r = await scheduleDay(c, daily)
      if (!r.ok) throw new Error(r.reason)
      console.log(`scheduled ${day}`)
    }
  })
  console.log('prompt bank loaded')
}

async function report(day) {
  const q = (sql, params) => pool.query(sql, params).then((r) => r.rows)
  const [daily] = await q('SELECT status FROM dailies WHERE day = $1', [day])
  if (!daily) fail(`Nothing ran on ${day}`)
  console.log(`\n${day} (${daily.status})\n`)

  const prompts = await q(
    `SELECT dp.position, dp.prompt_id, dp.label, p.text,
            count(pa.*) FILTER (WHERE pa.locked_at IS NOT NULL)::int AS played,
            count(pa.*) FILTER (WHERE pa.timed_out)::int AS timed_out
     FROM daily_prompts dp JOIN prompts p ON p.id = dp.prompt_id
     LEFT JOIN plays pl ON pl.day = dp.day AND NOT pl.preview
     LEFT JOIN play_answers pa ON pa.play_id = pl.id AND pa.position = dp.position
     WHERE dp.day = $1 GROUP BY dp.position, dp.prompt_id, dp.label, p.text ORDER BY dp.position`,
    [day],
  )
  console.log('Timeouts (fix or drop prompts where many players ran out of time):')
  for (const p of prompts) {
    const rate = p.played ? p.timed_out / p.played : 0
    const flag = p.played >= 5 && rate >= 0.25 ? '  ⚠ high' : ''
    console.log(`  ${p.position}. ${p.prompt_id.padEnd(16)} ${p.timed_out}/${p.played} timed out (${Math.round(rate * 100)}%)${flag}`)
  }

  console.log('\nMisses to review (add the valid ones to content/prompts.json):')
  const misses = await q(
    `SELECT prompt_id, normalized, reason, count(*)::int AS n FROM misses
     WHERE day = $1 GROUP BY 1, 2, 3 ORDER BY prompt_id, n DESC`,
    [day],
  )
  if (!misses.length) console.log('  none')
  let current
  for (const m of misses) {
    if (m.prompt_id !== current) console.log(`  ${(current = m.prompt_id)}`)
    console.log(`    ${String(m.n).padStart(4)}× ${m.normalized}${m.reason === 'too_broad' ? '  (too broad)' : ''}`)
  }

  console.log('\nThe next week:')
  const ahead = await q(`SELECT day, status FROM dailies WHERE day > $1 AND day <= $2`, [day, addDays(day, 7)])
  const have = new Map(ahead.map((r) => [r.day, r.status]))
  for (let i = 1; i <= 7; i++) {
    const d = addDays(day, i)
    console.log(`  ${d}  ${have.has(d) ? `✓ ${have.get(d)}` : '✗ nothing scheduled'}`)
  }
}

try {
  await migrate()
  switch (cmd) {
    case 'suggest':
      await suggest(Number(args[0]) || 10)
      break
    case 'check':
      if (!args.length) fail('Usage: check <day>')
      for (const d of days(args)) if (!(await check(d))) process.exitCode = 1
      break
    case 'load':
      if (!args.length) fail('Usage: load <day> [<day>...]')
      await load(days(args))
      break
    case 'preview':
      if (!args[0]) fail('Usage: preview <day>')
      console.log(`Set DAILY_PREVIEW=1 on the api, then open on your phone:\n  http://<your computer's LAN address>:5173/?day=${days(args)[0]}`)
      console.log('Preview plays are never counted and their misses are not saved.')
      break
    case 'report':
      await report(days([args[0] ?? addDays(gameDay(), -1)])[0])
      break
    case 'tick':
      console.log((await tick()).join('\n') || 'nothing to publish or close')
      break
    default:
      console.log('Commands: suggest, check <day>, load <day>..., preview <day>, report [day], tick')
  }
} catch (err) {
  console.error(err.message)
  process.exitCode = 1
} finally {
  await pool.end()
}
