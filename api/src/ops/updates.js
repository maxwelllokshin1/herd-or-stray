// A Discord message every time the game's data changes:
//   📊 at the reset, when yesterday's daily answers go into the popularity counts
//      (with that day's Unlimited play, which counts as it happens)
//   🧠 when answers are learned from players (only when there are new ones)
//   📚 when a deploy loads new questions or answers from prompts.json
// None of them ever throws: a message that can't be sent is only logged.
import { pool } from '../db.js'
import { DAILY_TZ } from '../daily/clock.js'
import { sendDiscord } from './discord.js'
import { dayLabel, learnedLines, n, plain, plural } from './format.js'

async function send(text) {
  try {
    await sendDiscord(text)
  } catch (err) {
    console.error('[updates] could not send to Discord:', err.message)
  }
}

// ---- 📊 a day closed --------------------------------------------------------

/** What changed when `day` closed: its players, answers per question, and that day's Unlimited play. */
export async function dayClosedFacts(day) {
  const q = (sql) => pool.query(sql, [day]).then((r) => r.rows)
  const [{ players }] = await q('SELECT count(*)::int AS players FROM plays WHERE day = $1 AND NOT preview')
  const picks = await q(
    `SELECT dp.position, dp.label, p.text, a.name, count(pa.answer_id)::int AS times
     FROM daily_prompts dp
     JOIN prompts p ON p.id = dp.prompt_id
     LEFT JOIN plays pl ON pl.day = dp.day AND NOT pl.preview
     LEFT JOIN play_answers pa ON pa.play_id = pl.id AND pa.position = dp.position AND pa.answer_id IS NOT NULL
     LEFT JOIN answers a ON a.id = pa.answer_id
     WHERE dp.day = $1
     GROUP BY dp.position, dp.label, p.text, a.name
     ORDER BY dp.position, times DESC`,
  )
  const questions = []
  for (const r of picks) {
    let x = questions.find((y) => y.position === r.position)
    if (!x) questions.push((x = { position: r.position, label: r.label, text: r.text, answers: 0, top: null, topTimes: 0 }))
    if (!r.name) continue
    x.answers += r.times
    if (r.times > x.topTimes) Object.assign(x, { top: r.name, topTimes: r.times })
  }
  const [unlimited] = await pool
    .query(
      `SELECT count(DISTINCT ur.id)::int AS rounds, count(uq.answer_id)::int AS answers
       FROM unlimited_rounds ur LEFT JOIN unlimited_questions uq ON uq.round_id = ur.id
       WHERE (ur.created_at AT TIME ZONE $2)::date = $1`,
      [day, DAILY_TZ],
    )
    .then((r) => r.rows)
  return { day, players, questions, unlimited }
}

export function formatDayClosed({ day, players, questions, unlimited }) {
  const answers = questions.reduce((t, x) => t + (x.label === 'stray' ? 0 : x.answers), 0) // only Herd answers count
  const out = [`📊 **Data updated: ${dayLabel(day)}'s daily is in**`]
  if (!players) out.push('- Nobody played the daily, so its counts stay the same')
  else out.push(`- ${plural(players, 'player')} · ${plural(answers, 'answer')} added to the popularity counts`)
  out.push(`- Unlimited that day: ${plural(unlimited.rounds, 'round')} · ${plural(unlimited.answers, 'answer')} counted`)
  if (players) {
    for (const x of questions) {
      const top = x.top ? `top: ${plain(x.top)} (${n(x.topTimes)} of ${n(x.answers)})` : 'no answers'
      out.push(`${x.position}. ${x.label === 'stray' ? '🐺' : '🐑'} ${plain(x.text)} | ${top}`)
    }
  }
  return out.join('\n')
}

export async function announceDayClosed(day) {
  try {
    await send(formatDayClosed(await dayClosedFacts(day)))
  } catch (err) {
    console.error('[updates] day closed message failed:', err.message)
  }
}

// ---- 🧠 answers learned -------------------------------------------------------

export function formatLearned(learned) {
  return [`🧠 **Data updated: learned ${plural(learned.length, 'new answer')}**`, ...learnedLines(learned)].join('\n')
}

/** Answers learned since `since` (a Date), announced if there are any. */
export async function announceLearned(since) {
  try {
    const { rows } = await pool.query(
      `SELECT a.prompt_id, p.text, a.name, a.learned_players AS players
       FROM answers a JOIN prompts p ON p.id = a.prompt_id
       WHERE a.source = 'learned' AND a.learned_at >= $1
         AND a.learned_players IS NOT NULL -- (null: you added it on the stats page)
       ORDER BY a.learned_at`,
      [since],
    )
    if (rows.length) await send(formatLearned(rows))
  } catch (err) {
    console.error('[updates] learned message failed:', err.message)
  }
}

// ---- 📚 question bank loaded ----------------------------------------------------

/** How big the bank is: compare one taken before loading prompts.json with one after. */
export async function bankSize() {
  const { rows } = await pool.query(
    `SELECT (SELECT count(*)::int FROM prompts) AS questions,
            (SELECT count(*)::int FROM answers WHERE source = 'bank') AS answers`,
  )
  return rows[0]
}

export function formatBankLoaded(before, after) {
  const q = after.questions - before.questions
  const a = after.answers - before.answers
  return [
    '📚 **Data updated: question bank loaded**',
    `- ${plural(after.questions, 'question')}${q ? ` (${q > 0 ? '+' : ''}${n(q)})` : ''} · ${plural(after.answers, 'answer')}${a ? ` (${a > 0 ? '+' : ''}${n(a)})` : ''}`,
  ].join('\n')
}

/** Only when the deploy actually changed the bank. */
export async function announceBankLoaded(before, after) {
  if (before.questions === after.questions && before.answers === after.answers) return
  await send(formatBankLoaded(before, after))
}
