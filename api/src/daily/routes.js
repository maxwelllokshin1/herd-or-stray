import { Router } from 'express'
import { isDay } from './clock.js'
import { GameError, answer, open, start, state } from './service.js'

const PLAYER_ID = /^[A-Za-z0-9_-]{8,64}$/

// Pulls and checks the fields every daily request shares.
function input(req) {
  const src = { ...req.query, ...req.body }
  const playerId = src.playerId
  if (playerId !== undefined && !PLAYER_ID.test(playerId)) throw new GameError(400, 'Bad player id')
  const day = src.day || undefined
  if (day !== undefined && !isDay(day)) throw new GameError(400, 'Bad day')
  const position = src.position === undefined ? undefined : Number(src.position)
  if (position !== undefined && !(Number.isInteger(position) && position >= 1 && position <= 5)) {
    throw new GameError(400, 'Bad question number')
  }
  const name = String(src.name ?? '').trim().slice(0, 20)
  return { playerId, day, position, name, text: src.text }
}

const handle = (fn, { needsPlayer = true } = {}) => async (req, res) => {
  try {
    const args = input(req)
    if (needsPlayer && !args.playerId) throw new GameError(400, 'Missing player id')
    res.json(await fn(args))
  } catch (err) {
    if (err instanceof GameError) return res.status(err.status).json({ error: err.message })
    console.error(err)
    res.status(500).json({ error: 'Something went wrong' })
  }
}

export const dailyRoutes = Router()
dailyRoutes.get('/', handle(state, { needsPlayer: false }))
dailyRoutes.post('/start', handle(start))
dailyRoutes.post('/open', handle(open))
dailyRoutes.post('/answer', handle(answer))
