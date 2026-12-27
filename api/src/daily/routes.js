import { Router } from 'express'
import { isDay } from './clock.js'
import { GameError, answer, open, start, state } from './service.js'
import { deletePlayer } from './privacy.js'
import { submitFeedback } from '../feedback/feedback.js'
import { newRound, unlimitedAnswer, unlimitedOpen, unlimitedState } from './unlimited.js'
import { requestFailed } from '../ops/errors.js'
import { recordArrival } from '../ops/arrivals.js'

const PLAYER_ID = /^[A-Za-z0-9_-]{8,64}$/

// Pulls and checks the fields every daily request shares.
function input(req) {
  const src = { ...req.query, ...req.body }
  // the player id comes in a header (older clients sent it in the request)
  const playerId = req.get('x-player-id') ?? src.playerId
  if (playerId !== undefined && !PLAYER_ID.test(playerId)) throw new GameError(400, 'Bad player id')
  const day = src.day || undefined
  if (day !== undefined && !isDay(day)) throw new GameError(400, 'Bad day')
  const position = src.position === undefined ? undefined : Number(src.position)
  if (position !== undefined && !(Number.isInteger(position) && position >= 1 && position <= 6)) {
    throw new GameError(400, 'Bad question number')
  }
  // a name as people write them: letters in any language, spaces, ' - .
  const name = String(src.name ?? '')
    .normalize('NFC')
    .replace(/[^\p{L}\p{M}' .’-]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 20)
  const round = src.round === undefined || src.round === '' ? undefined : Number(src.round)
  if (round !== undefined && !(Number.isInteger(round) && round > 0)) throw new GameError(400, 'Bad round')
  const timeLimitMs = src.timeLimitMs === undefined ? undefined : Number(src.timeLimitMs)
  return { playerId, day, position, name, text: src.text, round, timeLimitMs }
}

const handle = (fn, { needsPlayer = true } = {}) => async (req, res) => {
  try {
    const args = input(req)
    if (needsPlayer && !args.playerId) throw new GameError(400, 'Missing player id')
    res.json(await fn(args, req))
  } catch (err) {
    if (err instanceof GameError) return res.status(err.status).json({ error: err.message })
    requestFailed(req, err)
    res.status(500).json({ error: 'Something went wrong' })
  }
}

export const dailyRoutes = Router()
dailyRoutes.get('/', handle(state, { needsPlayer: false }))
dailyRoutes.post('/start', handle(start))
dailyRoutes.post('/open', handle(open))
dailyRoutes.post('/answer', handle(answer))

export const unlimitedRoutes = Router()
unlimitedRoutes.get('/', handle(unlimitedState))
unlimitedRoutes.post('/new', handle(newRound))
unlimitedRoutes.post('/open', handle(unlimitedOpen))
unlimitedRoutes.post('/answer', handle(unlimitedAnswer))

export const playerRoutes = Router()
playerRoutes.post('/delete', handle(deletePlayer))
// a new device's first visit: where it came from (ops/arrivals.js)
playerRoutes.post('/hello', handle(({ playerId }, req) => recordArrival({ playerId, source: req.body?.source, referrer: req.body?.referrer })))

// Feedback form: the player id (for the daily limit and "delete my data"), plus
// what they wrote. The spam checks are in feedback/spam.js.
export const feedbackRoutes = Router()
feedbackRoutes.post('/', handle(({ playerId }, req) => {
  const { kind, message, website, elapsedMs } = req.body ?? {}
  return submitFeedback({ playerId, kind, message, website, elapsedMs })
}))
