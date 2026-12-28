// /api/barn: friends mode (see barn.js). Answers are checked the same way as
// the daily's (guesses that don't count are kept for review), and like
// Unlimited, each answer adds to its worldwide count right away. So does a
// like. Each player adds one answer per prompt and one like per answer, ever
// (barn_tallies), so a room can't stuff the counts by playing a prompt again.
import { Router } from 'express'
import { pool } from '../db.js'
import { gameDay } from '../daily/clock.js'
import { bothWaysBank, readBlocked, readBlockedNames, readRetired } from '../daily/content.js'
import { resolveGuess } from '../daily/guess.js'
import { SUGGEST_VIA } from '../daily/text.js'
import { requestFailed } from '../ops/errors.js'
import { BarnError, CODE_RE, TIMES, createBarns } from './barn.js'
import { packOf } from './packs.js'

const PLAYER_ID = /^[A-Za-z0-9_-]{8,64}$/
const KEEP_HOURS = 3

function shuffle(list) {
  const a = [...list]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/**
 * `count` prompts from the packs that can be asked both ways (or, with label
 * 'stray', ones for the wolf: Stray prompts too). Not today's daily, and ones
 * this room hasn't had first.
 */
async function pickQuestions({ count, packs, used, label }) {
  const { rows } = await pool.query(
    `SELECT p.id, p.text, p.label, ex.id AS example_id, ex.name AS example FROM prompts p
     LEFT JOIN answers ex ON ex.id = p.example_id
     WHERE EXISTS (SELECT 1 FROM answer_spellings s WHERE s.prompt_id = p.id)
       AND p.id NOT IN (SELECT prompt_id FROM daily_prompts WHERE day = $1)`,
    [gameDay()],
  )
  const bank = await bothWaysBank()
  const retired = await readRetired() // (still in the database, for the days they ran)
  const inPacks = rows.filter((r) => !retired.has(r.id) && packs.includes(packOf(r.text)) && (bank.has(r.id) || (label && r.label === label)))
  const fresh = shuffle(inPacks.filter((r) => !used.includes(r.id)))
  const seen = shuffle(inPacks.filter((r) => used.includes(r.id)))
  return [...fresh, ...seen].slice(0, count).map((r) => ({ promptId: r.id, text: r.text, example: r.example_id == null ? null : { answerId: r.example_id, name: r.example } }))
}

async function judge(promptId, input) {
  const m = await resolveGuess(promptId, input)
  if (m.result === 'empty') return { status: 'retry', reason: 'empty' }
  if (m.result !== 'match') {
    await pool
      .query('INSERT INTO misses (day, prompt_id, input, normalized, reason) VALUES ($1, $2, $3, $4, $5)', [
        gameDay(),
        promptId,
        input,
        m.text,
        m.result,
      ])
      .catch((err) => console.error('[barn] miss', err.message))
    return { status: 'retry', reason: m.result, why: m.reason }
  }
  const { rows } = await pool.query('SELECT name FROM answers WHERE id = $1', [m.answerId])
  const name = rows[0]?.name ?? input
  if (SUGGEST_VIA.has(m.via)) return { status: 'suggest', suggestion: name }
  return { status: 'match', answerId: m.answerId, name }
}

async function worldCounts(promptId) {
  const { rows } = await pool.query('SELECT id, count FROM answers WHERE prompt_id = $1', [promptId])
  return Object.fromEntries(rows.map((r) => [r.id, r.count]))
}

async function answerName(answerId) {
  const { rows } = await pool.query('SELECT name FROM answers WHERE id = $1', [answerId])
  return rows[0]?.name ?? null
}

/** Answers given and liked in a barn, into the worldwide counts (see the top). */
async function tally(list) {
  for (const { playerId, promptId, answerId, kind } of list) {
    const key = kind === 'like' ? `like:${answerId}` : 'answer'
    await pool.query(
      `WITH fresh AS (
         INSERT INTO barn_tallies (player_id, prompt_id, key) VALUES ($1, $2, $3)
         ON CONFLICT DO NOTHING RETURNING 1)
       UPDATE answers SET count = count + 1
       WHERE id = $4 AND prompt_id = $2 AND EXISTS (SELECT 1 FROM fresh)`,
      [playerId, promptId, key, answerId],
    )
  }
}

const store = {
  save: (code, state) =>
    pool.query(
      `INSERT INTO barns (code, state, updated_at) VALUES ($1, $2, now())
       ON CONFLICT (code) DO UPDATE SET state = EXCLUDED.state, updated_at = now()`,
      [code, state],
    ),
  remove: (code) => pool.query('DELETE FROM barns WHERE code = $1', [code]),
}

export let barns = null

/** Starts friends mode: the barns saved before a restart come back, and the clock starts. */
export async function startBarns() {
  barns = createBarns({ pickQuestions, judge, worldCounts, answerName, tally, store, blocked: await readBlocked(), rudeNames: await readBlockedNames() })
  await pool.query(`DELETE FROM barns WHERE updated_at < now() - make_interval(hours => $1)`, [KEEP_HOURS])
  const { rows } = await pool.query('SELECT state FROM barns')
  barns.restore(rows.map((r) => r.state))
  if (rows.length) console.log(`[barn] ${rows.length} barn(s) back from before the restart`)
  let ticking = false
  setInterval(async () => {
    if (ticking) return
    ticking = true
    try {
      await barns.tick()
    } catch (err) {
      console.error('[barn] tick', err)
    } finally {
      ticking = false
    }
  }, 250)
  setInterval(() => barns.flush(), 1000)
}

function args(req) {
  const playerId = req.get('x-player-id')
  if (!playerId || !PLAYER_ID.test(playerId)) throw new BarnError(400, 'Bad player id')
  const code = req.params.code === undefined ? undefined : String(req.params.code).toUpperCase()
  if (code !== undefined && !CODE_RE.test(code)) throw new BarnError(404, "There's no flock with that code. Check the letters?")
  return { ...(req.body ?? {}), playerId, code }
}

const handle = (fn) => async (req, res) => {
  try {
    if (!barns) throw new BarnError(503, 'Starting up. Try again in a moment!')
    res.json(await fn(args(req), req, res))
  } catch (err) {
    if (err instanceof BarnError) return res.status(err.status).json({ error: err.message })
    requestFailed(req, err)
    res.status(500).json({ error: 'Something went wrong' })
  }
}

export const barnRoutes = Router()

barnRoutes.post('/', handle(({ playerId, name, dog }) => barns.create({ playerId, name, dog })))

// the public rooms, for the list on the title screen
barnRoutes.get('/public', (req, res, next) => {
  res.set('Cache-Control', 'no-store')
  return handle(() => ({ rooms: barns.openRooms() }))(req, res, next)
})

// long poll: ?v=<the version you have>. Answers straight away if the barn has
// changed since, otherwise as soon as it does (or after a while anyway).
barnRoutes.get('/:code', async (req, res) => {
  res.set('Cache-Control', 'no-store')
  try {
    if (!barns) throw new BarnError(503, 'Starting up. Try again in a moment!')
    const { playerId, code } = args(req)
    const since = req.query.v === undefined || req.query.v === '' ? null : Number(req.query.v)
    const w = barns.wait({ code, playerId, since })
    if (w.now) return res.json(w.now)
    const timer = setTimeout(() => {
      w.cancel()
      if (!res.headersSent) res.json(w.view())
    }, TIMES.poll)
    res.on('close', () => {
      clearTimeout(timer)
      w.cancel()
    })
    const view = await w.promise
    clearTimeout(timer)
    if (!res.headersSent) res.json(view)
  } catch (err) {
    if (err instanceof BarnError) return res.status(err.status).json({ error: err.message })
    requestFailed(req, err)
    res.status(500).json({ error: 'Something went wrong' })
  }
})

for (const action of ['join', 'leave', 'color', 'dog', 'options', 'start', 'answer', 'typing', 'guard', 'next', 'react', 'again']) {
  barnRoutes.post(`/:code/${action}`, handle((a) => barns[action](a)))
}
