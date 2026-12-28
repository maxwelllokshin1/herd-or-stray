// Unlimited mode: rounds of 3 random cards (each prompt asked both ways, see
// cards.js), back to back.
// Same matching and scoring as the daily, but scored against the current
// counts, and each Herd answer adds 1 to its count right away (misses are still
// saved for review). The
// player picks the time per question in Settings.
import { withTx } from '../db.js'
import { gameDay } from './clock.js'
import { bothWaysBank, pickFor } from './content.js'
import { cardsOf, maxTotalOf, peek } from './cards.js'
import { judgeAnswer } from './scoring.js'
import { GameError, TIME_LIMIT_MS } from './service.js'
import { resolveGuess } from './guess.js'
import { SUGGEST_VIA } from './text.js'
import { LEARN } from './learn.js'

const GRACE_MS = 1500
const MAX_ROUNDS_PER_HOUR = 60 // stops a script from filling the database
export const TIME_CHOICES_MS = [10_000, 15_000, 20_000, 30_000, 45_000, 60_000]
const limitOf = (round) => round?.time_limit_ms || TIME_LIMIT_MS

async function findRound(c, playerId, roundId, lock = false) {
  const { rows } = await c.query(`SELECT * FROM unlimited_rounds WHERE id = $1 AND player_id = $2${lock ? ' FOR UPDATE' : ''}`, [
    roundId,
    playerId,
  ])
  if (!rows[0]) throw new GameError(404, 'Round not found')
  return rows[0]
}

async function expireLate(c, roundId, limitMs) {
  await c.query(
    `UPDATE unlimited_questions SET locked_at = now(), timed_out = true, points = 0
     WHERE round_id = $1 AND locked_at IS NULL AND opened_at IS NOT NULL
       AND opened_at < now() - make_interval(secs => $2::float / 1000)`,
    [roundId, limitMs + GRACE_MS],
  )
}

/** Same shape as the daily's state, so the client draws both the same way. */
export async function unlimitedState({ playerId, round }) {
  if (!round) return { mode: 'unlimited', started: false, timeLimitMs: TIME_LIMIT_MS, maxTotal: 0, peeks: {}, questions: [] }
  return withTx(async (c) => {
    const limit = limitOf(await findRound(c, playerId, round))
    await expireLate(c, round, limit)
    const { rows } = await c.query(
      `SELECT q.*, p.text, ex.name AS example, a.name AS answer_name FROM unlimited_questions q
       JOIN prompts p ON p.id = q.prompt_id LEFT JOIN answers ex ON ex.id = p.example_id LEFT JOIN answers a ON a.id = q.answer_id
       WHERE q.round_id = $1 ORDER BY q.position`,
      [round],
    )
    const cards = cardsOf(rows)
    const questions = rows.map((r) => {
      const base = { position: r.position, number: r.position, label: r.label, ...cards.get(r.position) }
      if (!r.opened_at) return { ...base, state: 'new' }
      if (!r.locked_at) {
        const remainingMs = Math.max(0, limit - (Date.now() - new Date(r.opened_at).getTime()))
        return { ...base, state: 'open', prompt: r.text, example: r.example, remainingMs }
      }
      return {
        ...base,
        state: 'locked',
        prompt: r.text,
        example: r.example,
        answer: r.answer_name,
        input: r.input,
        share: r.share,
        points: r.points,
        timedOut: r.timed_out,
      }
    })
    // a card with every side answered can show what others said
    const peeks = {}
    for (const r of rows) {
      const { card } = cards.get(r.position)
      if (peeks[card] || !questions.every((x) => x.card !== card || x.state === 'locked')) continue
      const { rows: answers } = await c.query('SELECT name, source, count FROM answers WHERE prompt_id = $1', [r.prompt_id])
      peeks[card] = peek(answers.filter((a) => a.name !== r.example), String(round))
    }
    return {
      mode: 'unlimited',
      round,
      started: true,
      done: questions.every((q) => q.state === 'locked'),
      timeLimitMs: limit,
      maxTotal: maxTotalOf(rows),
      peeks,
      total: questions.reduce((s, q) => s + (q.points ?? 0), 0),
      questions,
    }
  })
}

/** A fresh round: prompts this player hasn't had lately, and not today's daily. */
export async function newRound({ playerId, timeLimitMs }) {
  const limit = TIME_CHOICES_MS.includes(timeLimitMs) ? timeLimitMs : TIME_LIMIT_MS
  const bothWays = await bothWaysBank()
  const round = await withTx(async (c) => {
    const { rows: recent } = await c.query(
      `SELECT count(*)::int AS n FROM unlimited_rounds WHERE player_id = $1 AND created_at > now() - interval '1 hour'`,
      [playerId],
    )
    if (recent[0].n >= MAX_ROUNDS_PER_HOUR) throw new GameError(429, "That's a lot of rounds! Take a breather and try again soon.")

    const today = gameDay()
    const { rows: prompts } = await c.query(
      `SELECT id FROM prompts p
       WHERE EXISTS (SELECT 1 FROM answer_spellings s WHERE s.prompt_id = p.id)
         AND id NOT IN (SELECT prompt_id FROM daily_prompts WHERE day = $1)`,
      [today],
    )
    // when this player last had each prompt, so recent ones come last
    const { rows: seen } = await c.query(
      `SELECT q.prompt_id, max(r.created_at)::date::text AS day FROM unlimited_questions q
       JOIN unlimited_rounds r ON r.id = q.round_id WHERE r.player_id = $1 GROUP BY q.prompt_id`,
      [playerId],
    )
    const runs = new Map(seen.map((s) => [s.prompt_id, [s.day]]))
    const picked = pickFor(today, prompts.flatMap((p) => bothWays.get(p.id) ?? []), runs)
    if (!picked) throw new GameError(503, 'Not enough prompts loaded for a round yet')

    const { rows } = await c.query('INSERT INTO unlimited_rounds (player_id, time_limit_ms) VALUES ($1, $2) RETURNING id', [
      playerId,
      limit,
    ])
    const id = rows[0].id
    for (const [i, p] of picked.prompts.entries()) {
      await c.query('INSERT INTO unlimited_questions (round_id, position, prompt_id, label) VALUES ($1, $2, $3, $4)', [
        id,
        i + 1,
        p.id,
        p.label,
      ])
    }
    return id
  })
  return unlimitedState({ playerId, round })
}

export async function unlimitedOpen({ playerId, round, position }) {
  await withTx(async (c) => {
    const r = await findRound(c, playerId, round, true)
    await expireLate(c, round, limitOf(r))
    const { rows } = await c.query('SELECT position, opened_at, locked_at FROM unlimited_questions WHERE round_id = $1', [round])
    const q = rows.find((r) => r.position === position)
    if (!q) throw new GameError(404, 'No such question')
    if (rows.some((r) => r.position < position && !r.locked_at)) throw new GameError(409, 'Answer the earlier questions first')
    if (!q.opened_at) await c.query('UPDATE unlimited_questions SET opened_at = now() WHERE round_id = $1 AND position = $2', [round, position])
  })
  return unlimitedState({ playerId, round })
}

export async function unlimitedAnswer({ playerId, round, position, text }) {
  const receivedAt = Date.now() // looking up the answer takes a moment; that time isn't the player's
  const input = String(text ?? '').slice(0, 80)
  const promptId = await withTx(async (c) => {
    await findRound(c, playerId, round)
    const { rows } = await c.query('SELECT prompt_id FROM unlimited_questions WHERE round_id = $1 AND position = $2', [round, position])
    if (!rows[0]) throw new GameError(404, 'No such question')
    return rows[0].prompt_id
  })
  const m = await resolveGuess(promptId, input)

  return withTx(async (c) => {
    const limit = limitOf(await findRound(c, playerId, round))
    const { rows } = await c.query('SELECT * FROM unlimited_questions WHERE round_id = $1 AND position = $2 FOR UPDATE', [
      round,
      position,
    ])
    const q = rows[0]
    if (!q?.opened_at) throw new GameError(409, 'Open the question first')
    if (q.locked_at) return { status: 'locked', position }

    const elapsed = receivedAt - new Date(q.opened_at).getTime()
    if (elapsed > limit + GRACE_MS) {
      await c.query('UPDATE unlimited_questions SET locked_at = now(), timed_out = true, points = 0 WHERE round_id = $1 AND position = $2', [
        round,
        position,
      ])
      return { status: 'locked', timedOut: true, points: 0, position }
    }
    const remainingMs = Math.max(0, limit - elapsed)
    // every guess is kept with the question, for learning new answers (learn.js)
    if (input.trim()) {
      await c.query(
        'UPDATE unlimited_questions SET tries = tries || $3::text WHERE round_id = $1 AND position = $2 AND cardinality(tries) < $4',
        [round, position, input, LEARN.maxTriesKept],
      )
    }
    if (m.result === 'empty') return { status: 'retry', reason: 'empty', remainingMs, position }
    if (m.result !== 'match') {
      await c.query('INSERT INTO misses (day, prompt_id, input, normalized, reason) VALUES ($1, $2, $3, $4, $5)', [
        gameDay(),
        q.prompt_id,
        input,
        m.text,
        m.result,
      ])
      return { status: 'retry', reason: m.result, why: m.reason, remainingMs, position }
    }
    // a fixed spelling or a close answer: check with the player first
    if (SUGGEST_VIA.has(m.via)) {
      const { rows } = await c.query('SELECT name FROM answers WHERE id = $1', [m.answerId])
      return { status: 'suggest', suggestion: rows[0].name, remainingMs, position }
    }
    const { rows: counts } = await c.query('SELECT id, name, count FROM answers WHERE prompt_id = $1', [q.prompt_id])
    const hit = counts.find((r) => r.id === m.answerId)
    const { rows: given } = await c.query('SELECT example_id FROM prompts WHERE id = $1', [q.prompt_id])
    const example = given[0]?.example_id
    const { share, points } = judgeAnswer(q.label, m.answerId, counts, example)
    await c.query(
      `UPDATE unlimited_questions SET locked_at = now(), answer_id = $3, input = $4, share = $5, points = $6
       WHERE round_id = $1 AND position = $2`,
      [round, position, m.answerId, input, share, points],
    )
    // every Herd answer adds to the count (a Stray one was picked for being rare,
    // so it says nothing about what most people say), so the answer list keeps learning (a
    // day's own scoring uses counts frozen when it went live, so this never
    // changes the daily mid-day). One vote per player per prompt, so nobody
    // can stuff an answer by replaying the same question over and over.
    // (nor does giving back the example)
    if (q.label === 'herd' && m.answerId !== example) await c.query(
      `UPDATE answers SET count = count + 1
       WHERE id = $1 AND NOT EXISTS (
         SELECT 1 FROM unlimited_questions uq JOIN unlimited_rounds ur ON ur.id = uq.round_id
         WHERE ur.player_id = (SELECT player_id FROM unlimited_rounds WHERE id = $2)
           AND uq.prompt_id = $3 AND uq.label = 'herd' AND uq.answer_id IS NOT NULL
           AND NOT (uq.round_id = $2 AND uq.position = $4))`,
      [m.answerId, round, q.prompt_id, position],
    )
    return { status: 'locked', answer: hit.name, share, points, position }
  })
}
