#!/usr/bin/env node
// Tools for running the daily. Run inside the api container:
//   docker compose exec api npm run daily -- <command>
//
//   check           run the checks on every prompt in content/prompts.json
//   sync            load content/prompts.json into the database (keeps counts players added)
//   plan [--redo]   make sure today and the next 7 days are scheduled (the server also does this every minute);
//                   --redo picks every day that isn't live yet again (after big changes to the bank)
//   rebuild [--force]
//                   pick today's daily again, now, with new questions. Today's plays are deleted, so it
//                   needs --force once anyone has played
//   show [day]      what's scheduled for a day (default: today)
//   preview <day>   print the link to play a scheduled day on your phone
//   report [day]    after the day: misses, timeouts, and whether the next week is ready
//   tick            publish/close/plan now instead of waiting for the minute timer
//   learn [--dry]   add answers that enough players typed (the server does this every hour);
//                   --dry only shows what it would add
//   learned [days]  answers learned from players in the last 7 (or n) days, with the command to remove each
//   rejects [n] [--check]
//                   the 200 (or n) most refused guesses of the last 90 days, sorted into piles, and
//                   how many good guesses each question refuses; --check looks the unknown ones up on
//                   Wikidata first, which adds the good ones (about a second each)
//   unlearn <prompt> <answer>
//                   remove a learned answer for good (it's never learned again)
//   diagnose [--send]
//                   the daily Discord report: prints it, or posts it with --send
//                   (on the server, deploy/diagnose.sh runs this every morning)
import { pool, withTx } from '../src/db.js'
import { addDays, gameDay, isDay } from '../src/daily/clock.js'
import { MANUAL_CHECKS, PROMPTS_PER_DAY, checkPrompt, planDays, readBank, readBlocked, reopenDay, syncBank } from '../src/daily/content.js'
import { worksBothWays } from '../src/daily/themes.js'
import { migrate } from '../src/setup.js'
import { tick } from '../src/daily/service.js'
import { learnAnswers, listLearned, unlearnAnswer, unlearnCommand } from '../src/daily/learn.js'
import { formatReport, gatherReport } from '../src/ops/report.js'
import { sendDiscord } from '../src/ops/discord.js'
import { rejectRates, sortRejects } from '../src/ops/rejects.js'

const [cmd, ...args] = process.argv.slice(2)
const days = (list) => {
  for (const d of list) if (!isDay(d)) fail(`"${d}" is not a day (use YYYY-MM-DD)`)
  return list
}
function fail(msg) {
  console.error(msg)
  process.exit(1)
}

async function check() {
  const bank = await readBank()
  const blocked = await readBlocked()
  const problems = bank.flatMap((p) => checkPrompt(p, blocked))
  const ids = new Set()
  for (const p of bank) {
    if (ids.has(p.id)) problems.push(`prompt id "${p.id}" is used twice`)
    ids.add(p.id)
  }
  const cards = bank.filter(worksBothWays).length
  console.log(`${bank.length} prompts, ${cards} of them work both ways (about ${Math.floor(cards / PROMPTS_PER_DAY)} days of dailies)\n`)
  console.log('Automatic checks:')
  if (problems.length) problems.forEach((p) => console.log(`  ✗ ${p}`))
  else console.log('  ✓ every prompt has a label, answers with counts of at least 1, no spelling pointing to two answers, no blocked words')
  console.log('\nCheck these yourself:')
  MANUAL_CHECKS.forEach((m) => console.log(`  [ ] ${m}`))
  return problems.length === 0
}

async function show(day) {
  const { rows } = await pool.query(
    `SELECT d.status, dp.label, p.id, p.text,
            (SELECT string_agg(a.name || ' ' || round(100.0 * a.count / t.total) || '%', ', ' ORDER BY a.count DESC)
             FROM answers a, (SELECT sum(count) AS total FROM answers WHERE prompt_id = p.id) t
             WHERE a.prompt_id = p.id) AS answers
     FROM dailies d JOIN daily_prompts dp ON dp.day = d.day JOIN prompts p ON p.id = dp.prompt_id
     WHERE d.day = $1 ORDER BY dp.position`,
    [day],
  )
  if (!rows.length) return console.log(`Nothing scheduled for ${day}`)
  console.log(`\n${day} (${rows[0].status})\n`)
  for (const r of rows) {
    console.log(`  [${r.label.toUpperCase()}] ${r.text}   (${r.id})`)
    console.log(`    ${r.answers.length > 300 ? r.answers.slice(0, 300) + '...' : r.answers}\n`)
  }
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
    case 'check':
      if (!(await check())) process.exitCode = 1
      break
    case 'sync': {
      if (!(await check())) fail('\nFix the problems above first.')
      const bank = await readBank()
      await withTx((c) => syncBank(c, bank))
      console.log(`\nloaded ${bank.length} prompts`)
      break
    }
    case 'plan':
      console.log((await withTx(async (c) => planDays(c, await readBank(), gameDay(), undefined, { redo: args.includes('--redo') }))).join('\n') || 'the next week is already planned')
      break
    case 'rebuild': {
      const today = gameDay()
      const { rows } = await pool.query('SELECT count(*)::int AS n FROM plays WHERE day = $1', [today])
      if (rows[0].n && !args.includes('--force')) fail(`${rows[0].n} play(s) today would be deleted, and those players start again. If that's fine: npm run daily -- rebuild --force`)
      await withTx((c) => reopenDay(c, today))
      console.log((await tick()).join('\n'))
      await show(today)
      break
    }
    case 'show':
      await show(days([args[0] ?? gameDay()])[0])
      break
    case 'preview':
      if (!args[0]) fail('Usage: preview <day>')
      console.log(`Set DAILY_PREVIEW=1 on the api, then open on your phone:\n  http://<your computer's LAN address>:5173/?day=${days(args)[0]}`)
      console.log('Preview plays are never counted and their misses are not saved.')
      break
    case 'report':
      await report(days([args[0] ?? addDays(gameDay(), -1)])[0])
      break
      break
    case 'tick':
      console.log((await tick()).join('\n') || 'nothing to do')
      break
    case 'learn':
      console.log((await learnAnswers({ dryRun: args.includes('--dry') })).join('\n') || 'nothing new to learn')
      break
    case 'learned': {
      const list = await listLearned(Number(args[0]) || 7)
      if (!list.length) console.log('nothing learned in that time')
      for (const a of list) {
        console.log(`${a.learned_at.toISOString().slice(0, 16).replace('T', ' ')}  ${a.prompt_id}: "${a.name}" (${a.players ? `${a.players} players` : 'added by you'}, count ${a.count})`)
        console.log(`    ${a.text}\n    remove: ${unlearnCommand(a.prompt_id, a.name)}`)
      }
      break
    }
    case 'rejects': {
      const list = await sortRejects({ limit: Number(args.find((a) => /^\d+$/.test(a))) || 200, check: args.includes('--check') })
      for (const [pile, rows] of [...Map.groupBy(list, (r) => r.pile)].sort((a, b) => b[1].length - a[1].length)) {
        console.log(`\n${pile}: ${rows.length}`)
        for (const r of rows) console.log(`  ${String(r.times).padStart(3)}× ${r.prompt_id.padEnd(18)} ${r.input}`)
      }
      const { days: since, rate, worst } = await rejectRates()
      console.log(`\nGood guesses refused, last ${since} days: ${(rate * 100).toFixed(1)}%`)
      for (const w of worst) console.log(`  ${(w.rate * 100).toFixed(1).padStart(5)}%  ${w.question} (${w.good} refused, ${w.accepted} accepted)`)
      break
    }
    case 'unlearn':
      if (args.length < 2) fail('Usage: unlearn <prompt id> <answer>')
      console.log(await unlearnAnswer(args[0], args.slice(1).join(' ')))
      break
    case 'diagnose': {
      const text = formatReport(await gatherReport())
      if (args.includes('--send')) {
        if (!(await sendDiscord(text))) process.exitCode = 1
        else console.log('sent to Discord')
      } else console.log(text)
      break
    }
    default:
      console.log('Commands: check, sync, plan [--redo], rebuild [--force], show [day], preview <day>, report [day], tick, learn [--dry], learned [days], rejects [n] [--check], unlearn <prompt> <answer>, diagnose [--send]')
  }
} catch (err) {
  console.error(err.message)
  process.exitCode = 1
} finally {
  await pool.end()
}
