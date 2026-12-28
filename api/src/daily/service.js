import { pool, withTx } from '../db.js'
import { addDays, gameDay } from './clock.js'
import { planDays, readBank } from './content.js'
import { judgeAnswer, outcome } from './scoring.js'
import { cardsOf, maxTotalOf, peek } from './cards.js'
import { themeFor } from './themes.js'
import { resolveGuess } from './guess.js'
import { streakOf } from './streak.js'
import { SUGGEST_VIA } from './text.js'
import { LEARN } from './learn.js'
import { alert } from '../ops/discord.js'
import { LOGS, recordError } from '../ops/errors.js'
import { announceDayClosed } from '../ops/updates.js'

export const TIME_LIMIT_MS = Number(process.env.DAILY_TIME_LIMIT_MS) || 20_000
const GRACE_MS = 1500 // network slack on top of the visible timer

// ---- reset time ------------------------------------------------------------

/**
 * Runs every minute (and at start-up). At the reset:
 *  - yesterday's daily closes: its accepted Herd answers are added to the
 *    counts for next time (past scores don't change, they were stored as
 *    played). Stray answers were picked for being rare, so they'd only blur
 *    what most people say.
 *  - today's daily is published and its counts frozen for the day
 */
export async function tick(now = new Date()) {
  const today = gameDay(now)
  const log = []

  // keep today and the coming week scheduled
  try {
    const bank = await readBank()
    log.push(...(await withTx((c) => planDays(c, bank, today))))
  } catch (err) {
    log.push(`planning failed: ${err.message}`)
  }

  const { rows: toClose } = await pool.query(`SELECT day FROM dailies WHERE status = 'live' AND day < $1`, [today])
  const closed = []
  for (const { day } of toClose) {
    await withTx(async (c) => {
      const { rows } = await c.query(`SELECT status FROM dailies WHERE day = $1 FOR UPDATE`, [day])
      if (rows[0]?.status !== 'live') return
      await c.query(
        `UPDATE answers a SET count = a.count + x.n
         FROM (SELECT pa.answer_id, count(*)::int AS n
               FROM play_answers pa JOIN plays p ON p.id = pa.play_id
               JOIN daily_prompts dp ON dp.day = p.day AND dp.position = pa.position AND dp.label = 'herd'
               JOIN prompts q ON q.id = dp.prompt_id
               WHERE p.day = $1 AND NOT p.preview AND pa.answer_id IS NOT NULL
                 AND pa.answer_id IS DISTINCT FROM q.example_id -- (it was given away)
               GROUP BY pa.answer_id) x
         WHERE a.id = x.answer_id`,
        [day],
      )
      await c.query(`UPDATE dailies SET status = 'closed', closed_at = now() WHERE day = $1`, [day])
      log.push(`closed ${day}`)
      closed.push(day)
    })
  }
  // 📊 to Discord: the day's answers are in the popularity counts now
  for (const day of closed) await announceDayClosed(day)

  await withTx(async (c) => {
    const { rows } = await c.query(`SELECT status FROM dailies WHERE day = $1 FOR UPDATE`, [today])
    if (rows[0]?.status !== 'scheduled') return
    await c.query(
      `INSERT INTO daily_counts (day, prompt_id, answer_id, count)
       SELECT $1, a.prompt_id, a.id, a.count
       FROM answers a JOIN daily_prompts dp ON dp.prompt_id = a.prompt_id AND dp.day = $1
       ON CONFLICT DO NOTHING`,
      [today],
    )
    await c.query(`UPDATE dailies SET status = 'live', published_at = now() WHERE day = $1`, [today])
    log.push(`published ${today}`)
  })
  return log
}

export function startScheduler() {
  let failures = 0
  const run = async () => {
    try {
      const log = await tick()
      failures = 0
      for (const l of log) {
        if (/failed|can't plan/.test(l)) await scheduleProblem(l)
        else console.log(`[daily] ${l}`)
      }
      await checkToday()
    } catch (err) {
      failures++
      if (failures === 1 || failures % 60 === 0) await recordError({ kind: 'Scheduler failed', place: 'daily scheduler (every minute)', err })
      else console.error('[daily] tick failed', err.message)
      // one bad minute can be a blip; three in a row means dailies stop changing over
      if (failures === 3) {
        await alert('tick', {
          what: `The daily scheduler has failed 3 minutes in a row: ${err.message}`,
          where: 'API, daily scheduler (api/src/daily/service.js, tick)',
          todo: 'Check the database is up (docker compose -f compose.prod.yaml ps). Restart the API: docker compose -f compose.prod.yaml restart api',
          look: LOGS,
          blame: 'the database connection, or a bug in the scheduler',
        })
      }
    }
  }
  run()
  return setInterval(run, 60_000)
}

// the scheduler runs every minute: save the same problem at most once an hour
const noted = new Map()
function firstThisHour(key) {
  const last = noted.get(key)
  if (last && Date.now() - last < 60 * 60_000) return false
  noted.set(key, Date.now())
  return true
}

// planning problems: saved for the report, an alert if today or tomorrow has no daily
async function scheduleProblem(line) {
  if (!firstThisHour(line)) return
  await recordError({ kind: 'Planning problem', place: 'daily planner', err: line, hint: 'docker compose -f compose.prod.yaml exec api npm run daily -- check' })
  const soon = [gameDay(), addDays(gameDay(), 1)]
  if (soon.some((d) => line.includes(d)) || /planning failed/.test(line)) {
    await alert('plan', {
      what: line,
      where: 'API, daily planner (api/src/daily/content.js, planDays)',
      todo: 'Run the checks and fix what they list in api/content/prompts.json, then ship it: npm run daily -- check, then ./deploy/update.sh',
      look: 'docker compose -f compose.prod.yaml exec api npm run daily -- check',
      blame: 'a problem in api/content/prompts.json',
    })
  }
}

// a minute after the reset, today's daily must be live
async function checkToday() {
  const { rows } = await pool.query('SELECT status FROM dailies WHERE day = $1', [gameDay()])
  if (rows[0]?.status === 'live' || !firstThisHour('today')) return
  await recordError({ kind: "Today's daily isn't live", place: 'daily scheduler', err: `status: ${rows[0]?.status ?? 'not planned'}` })
  await alert('today', {
    what: `Today's daily (${gameDay()}) isn't live (status: ${rows[0]?.status ?? 'not planned'}). Players see no daily.`,
    where: 'API, daily scheduler (api/src/daily/service.js, tick)',
    todo: 'Publish it by hand: docker compose -f compose.prod.yaml exec api npm run daily -- tick. If that says it can\'t plan, run npm run daily -- check',
    look: LOGS,
    blame: 'the daily planner or the question bank',
  })
}

// ---- playing ---------------------------------------------------------------

export class GameError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

// Which day a request plays: today, or (preview mode) a scheduled future day.
async function dayFor(c, requested) {
  const today = gameDay()
  if (!requested || requested === today) {
    const { rows } = await c.query('SELECT day, status FROM dailies WHERE day = $1', [today])
    if (rows[0]?.status !== 'live') throw new GameError(404, "There's no daily today yet. Check back soon!")
    return { day: today, preview: false }
  }
  if (process.env.DAILY_PREVIEW !== '1') throw new GameError(403, 'Previews are turned off')
  const { rows } = await c.query('SELECT day FROM dailies WHERE day = $1', [requested])
  if (!rows[0]) throw new GameError(404, `Nothing scheduled for ${requested}`)
  return { day: requested, preview: true }
}

async function questionsOf(c, day) {
  const { rows } = await c.query(
    `SELECT dp.position, dp.label, dp.prompt_id, p.text, p.example_id, ex.name AS example
     FROM daily_prompts dp JOIN prompts p ON p.id = dp.prompt_id LEFT JOIN answers ex ON ex.id = p.example_id
     WHERE dp.day = $1 ORDER BY dp.position`,
    [day],
  )
  return rows
}

// Counts used for scoring: frozen for a live day, current ones for a preview.
async function countsFor(c, day, promptId) {
  const frozen = await c.query('SELECT answer_id, count FROM daily_counts WHERE day = $1 AND prompt_id = $2', [day, promptId])
  if (frozen.rows.length) return frozen.rows
  const { rows } = await c.query('SELECT id AS answer_id, count FROM answers WHERE prompt_id = $1', [promptId])
  return rows
}

async function findPlay(c, day, playerId, lock = false) {
  const { rows } = await c.query(`SELECT * FROM plays WHERE day = $1 AND player_id = $2${lock ? ' FOR UPDATE' : ''}`, [day, playerId])
  return rows[0] ?? null
}

// The order this player sees the questions in: the day's order, the same for
// everyone. (For a while each play got its own shuffled order; plays started
// then keep the order they had.)
function orderOf(play, questions) {
  const all = questions.map((q) => q.position)
  const order = play?.question_order
  return order?.length === all.length && all.every((p) => order.includes(p)) ? order.map(Number) : all
}

// A question whose time ran out is scored 0, even if the player left.
async function expireLate(c, playId) {
  await c.query(
    `UPDATE play_answers SET locked_at = now(), timed_out = true, points = 0
     WHERE play_id = $1 AND locked_at IS NULL AND opened_at < now() - make_interval(secs => $2::float / 1000)`,
    [playId, TIME_LIMIT_MS + GRACE_MS],
  )
}

function resultOf(q, row) {
  return {
    position: q.position,
    label: q.label,
    prompt: q.text,
    example: q.example,
    answer: row.answer_name ?? null,
    input: row.input,
    share: row.share,
    points: row.points,
    timedOut: row.timed_out,
    outcome: outcome(q.label, row.points, row.timed_out),
  }
}

const BEAT_FROM = 5 // other finished plays before it means anything

/** The share of the day's other finished plays this total beats (null while too few have played). */
async function beatOf(c, day, playId, total, questions) {
  const { rows } = await c.query(
    `SELECT count(*)::int AS players, (count(*) FILTER (WHERE x.total < $3))::int AS lower
     FROM (SELECT sum(pa.points) AS total FROM plays p JOIN play_answers pa ON pa.play_id = p.id
           WHERE p.day = $1 AND p.id <> $2 AND NOT p.preview AND pa.locked_at IS NOT NULL
           GROUP BY p.id HAVING count(*) = $4) x`,
    [day, playId, total, questions],
  )
  const { players, lower } = rows[0]
  return players < BEAT_FROM ? null : Math.round((100 * lower) / players)
}

/** Everything the client needs to draw the daily for a player. */
export async function state({ day: requested, playerId }) {
  return withTx(async (c) => {
    const { day, preview } = await dayFor(c, requested)
    const questions = await questionsOf(c, day)
    const play = playerId ? await findPlay(c, day, playerId) : null
    let progress = []
    if (play) {
      await expireLate(c, play.id)
      const { rows } = await c.query(
        `SELECT pa.*, a.name AS answer_name FROM play_answers pa LEFT JOIN answers a ON a.id = pa.answer_id
         WHERE pa.play_id = $1 ORDER BY pa.position`,
        [play.id],
      )
      progress = rows
    }
    const byPos = new Map(progress.map((r) => [r.position, r]))
    const ordered = orderOf(play, questions).map((pos) => questions.find((x) => x.position === pos))
    const cards = cardsOf(ordered)
    const out = ordered.map((q, i) => ({ ...view(q, byPos.get(q.position)), number: i + 1, ...cards.get(q.position) }))
    function view(q, row) {
      if (!row) return { position: q.position, label: q.label, state: 'new' }
      if (!row.locked_at) {
        const remainingMs = Math.max(0, TIME_LIMIT_MS - (Date.now() - new Date(row.opened_at).getTime()))
        return { position: q.position, label: q.label, state: 'open', prompt: q.text, example: q.example, remainingMs }
      }
      return { ...resultOf(q, row), state: 'locked' }
    }
    const done = out.every((q) => q.state === 'locked')
    // a card with every side answered can show what others said
    const peeks = {}
    for (const q of ordered) {
      const { card } = cards.get(q.position)
      if (peeks[card] || !out.every((x) => x.card !== card || x.state === 'locked')) continue
      const { rows: answers } = await c.query(
        `SELECT a.name, a.source, coalesce(dc.count, a.count) AS count FROM answers a
         LEFT JOIN daily_counts dc ON dc.answer_id = a.id AND dc.day = $2 WHERE a.prompt_id = $1`,
        [q.prompt_id, day],
      )
      peeks[card] = peek(answers.filter((a) => a.name !== q.example), day)
    }
    // days in a row this player has played (not for previews)
    let streak = null
    if (playerId && !preview) {
      const { rows: played } = await c.query('SELECT day FROM plays WHERE player_id = $1 AND NOT preview', [playerId])
      streak = streakOf(played.map((r) => r.day), day)
    }
    const total = out.reduce((s, q) => s + (q.points ?? 0), 0)
    return {
      day,
      preview,
      timeLimitMs: TIME_LIMIT_MS,
      maxTotal: maxTotalOf(ordered),
      theme: ordered.some((q) => cards.get(q.position).sides > 1) ? themeFor(day).id : null,
      peeks,
      started: !!play,
      done,
      total,
      beat: done && play ? await beatOf(c, day, play.id, total, out.length) : null,
      streak,
      questions: out,
    }
  })
}

export async function start({ day: requested, playerId, name }) {
  await withTx(async (c) => {
    const { day, preview } = await dayFor(c, requested)
    if (!name && !preview) throw new GameError(400, 'Enter your name on the title screen first.')
    await c.query(
      `INSERT INTO plays (day, player_id, player_name, preview, question_order) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (day, player_id) DO NOTHING`,
      [day, playerId, name, preview, (await questionsOf(c, day)).map((q) => q.position)],
    )
  })
  return state({ day: requested, playerId })
}

/** Starts the clock on a question and reveals its prompt. One at a time, in order. */
export async function open({ day: requested, playerId, position }) {
  await withTx(async (c) => {
    const { day } = await dayFor(c, requested)
    const play = await findPlay(c, day, playerId, true)
    if (!play) throw new GameError(409, 'Start the daily first')
    await expireLate(c, play.id)
    const { rows } = await c.query('SELECT position, locked_at FROM play_answers WHERE play_id = $1', [play.id])
    const locked = new Set(rows.filter((r) => r.locked_at).map((r) => r.position))
    const opened = rows.find((r) => r.position === position)
    if (!opened) {
      const order = orderOf(play, await questionsOf(c, day))
      for (const p of order.slice(0, order.indexOf(position))) {
        if (!locked.has(p)) throw new GameError(409, 'Answer the earlier questions first')
      }
      await c.query('INSERT INTO play_answers (play_id, position, opened_at) VALUES ($1, $2, now())', [play.id, position])
    }
  })
  return state({ day: requested, playerId })
}

/**
 * A guess. Accepted -> locked in and scored. Too broad / not listed -> saved
 * as a miss and the player tries again with the time left. Out of time -> 0.
 */
export async function answer({ day: requested, playerId, position, text }) {
  const receivedAt = Date.now() // looking up the answer takes a moment; that time isn't the player's
  const input = String(text ?? '').slice(0, 80)
  const promptId = await withTx(async (c) => {
    const { day } = await dayFor(c, requested)
    const q = (await questionsOf(c, day)).find((x) => x.position === position)
    if (!q) throw new GameError(404, 'No such question')
    return q.prompt_id
  })
  const m = await resolveGuess(promptId, input)

  return withTx(async (c) => {
    const { day, preview } = await dayFor(c, requested)
    const play = await findPlay(c, day, playerId)
    if (!play) throw new GameError(409, 'Start the daily first')
    const { rows } = await c.query('SELECT * FROM play_answers WHERE play_id = $1 AND position = $2 FOR UPDATE', [
      play.id,
      position,
    ])
    const row = rows[0]
    if (!row) throw new GameError(409, 'Open the question first')
    const q = (await questionsOf(c, day)).find((x) => x.position === position)
    const reply = (extra) => ({ ...extra, position })

    if (row.locked_at) return reply({ status: 'locked' })

    const elapsed = receivedAt - new Date(row.opened_at).getTime()
    if (elapsed > TIME_LIMIT_MS + GRACE_MS) {
      await c.query(`UPDATE play_answers SET locked_at = now(), timed_out = true, points = 0 WHERE play_id = $1 AND position = $2`, [
        play.id,
        position,
      ])
      return reply({ status: 'locked', timedOut: true, points: 0, outcome: outcome(q.label, 0, true) })
    }
    const remainingMs = Math.max(0, TIME_LIMIT_MS - elapsed)
    // every guess is kept with the question, for learning new answers (learn.js)
    if (input.trim()) {
      await c.query(
        'UPDATE play_answers SET tries = tries || $3::text WHERE play_id = $1 AND position = $2 AND cardinality(tries) < $4',
        [play.id, position, input, LEARN.maxTriesKept],
      )
    }

    if (m.result === 'empty') return reply({ status: 'retry', reason: 'empty', remainingMs })
    if (m.result !== 'match') {
      if (!preview) {
        await c.query(
          'INSERT INTO misses (day, prompt_id, play_id, input, normalized, reason) VALUES ($1, $2, $3, $4, $5, $6)',
          [day, q.prompt_id, play.id, input, m.text, m.result],
        )
      }
      return reply({ status: 'retry', reason: m.result, why: m.reason, remainingMs })
    }

    // a fixed spelling or a close answer: check with the player first
    if (SUGGEST_VIA.has(m.via)) {
      const { rows } = await c.query('SELECT name FROM answers WHERE id = $1', [m.answerId])
      return reply({ status: 'suggest', suggestion: rows[0].name, remainingMs })
    }

    const counts = await countsFor(c, day, q.prompt_id)
    // an answer added after the day's counts were frozen counts with its own count
    const frozen = counts.find((r) => r.answer_id === m.answerId)
    const { rows: names } = await c.query('SELECT name, count FROM answers WHERE id = $1', [m.answerId])
    const scored = counts.map((r) => ({ id: r.answer_id, count: r.count }))
    if (!frozen) scored.push({ id: m.answerId, count: names[0].count })
    const { share, points } = judgeAnswer(q.label, m.answerId, scored, q.example_id)
    await c.query(
      `UPDATE play_answers SET locked_at = now(), answer_id = $3, input = $4, share = $5, points = $6
       WHERE play_id = $1 AND position = $2`,
      [play.id, position, m.answerId, input, share, points],
    )
    return reply({ status: 'locked', answer: names[0].name, share, points, outcome: outcome(q.label, points) })
  })
}
