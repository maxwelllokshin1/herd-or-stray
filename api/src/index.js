import express from 'express'
import pkg from '../package.json' with { type: 'json' }
import { pool } from './db.js'
import { migrate, autoload } from './setup.js'
import { dailyRoutes, unlimitedRoutes, playerRoutes, feedbackRoutes } from './daily/routes.js'
import { forwardPending } from './feedback/feedback.js'
import { startLearning } from './daily/learn.js'
import { startScheduler } from './daily/service.js'
import { errors, headers, limits, notFound, trustProxy } from './security.js'
import { alert } from './ops/discord.js'
import { LOGS, recordError } from './ops/errors.js'
import { announceBankLoaded, bankSize } from './ops/updates.js'
import { barnRoutes, barns, startBarns } from './friends/routes.js'
import { statsRoutes } from './ops/dashboard.js'
import { ogRoute } from './ops/og.js'
import { weatherRoute } from './weather/weather.js'

// a crash nobody caught: tell Discord, then exit so Docker starts a fresh API.
// (A crash right after starting is a crash loop: the server watchdog reports
// those, so they don't send one message per restart.)
async function crashed(err) {
  console.error('[crash]', err)
  if (process.uptime() > 300) {
    await alert('crash', {
      what: `The API crashed: ${err?.message ?? err}. Docker restarts it by itself.`,
      where: 'API process (uncaught error)',
      todo: 'Usually nothing: check the game loads. If it keeps happening, read the stack trace in the logs and fix the code it points to.',
      look: `${LOGS} | grep -A20 crash`,
      blame: 'a bug in the API code',
    })
  }
  process.exit(1)
}
process.on('uncaughtException', crashed)
process.on('unhandledRejection', crashed)

// once an hour at most, for problems that repeat every minute
const lastNoted = new Map()
const hourly = (key) => {
  if (Date.now() - (lastNoted.get(key) ?? 0) < 60 * 60_000) return false
  lastNoted.set(key, Date.now())
  return true
}

const app = express()
app.disable('x-powered-by') // don't advertise what the server runs
app.set('trust proxy', trustProxy())
app.use(headers)
app.use('/api', limits.all)
app.use(express.json({ limit: '10kb' })) // requests are tiny; refuse big bodies

app.get('/api/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1')
    res.json({ ok: true, db: 'up', version: pkg.version })
  } catch (err) {
    if (hourly('health')) recordError({ kind: 'Database unreachable', place: 'GET /api/health', err, hint: 'docker compose -f compose.prod.yaml ps db; docker compose -f compose.prod.yaml logs db --since 24h' })
    else console.error('[health]', err.message)
    res.status(503).json({ ok: false, db: 'down' })
  }
})

app.use(['/api/daily/answer', '/api/unlimited/answer'], limits.answers)
app.use('/api/unlimited/new', limits.rounds)
app.use('/api/player/delete', limits.delete)
app.use('/api/feedback', limits.feedback)
app.use('/api/barn', limits.barn)
app.post('/api/barn', limits.barns)
app.use('/api/daily', dailyRoutes)
app.use('/api/unlimited', unlimitedRoutes)
app.use('/api/player', playerRoutes)
app.use('/api/feedback', feedbackRoutes)
app.use('/api/barn', barnRoutes)
app.get('/api/weather', weatherRoute) // Ireland's, for the scenery
app.get('/api/og/:file', ogRoute) // the link preview picture: today's question
app.use('/api/stats', limits.stats, statsRoutes(() => barns?.live() ?? { rooms: 0, players: [] }))
app.use('/api', notFound)
app.use(errors)

await migrate()
if (process.env.DAILY_AUTOLOAD === '1') {
  // a broken prompts.json must not take the game down: the questions already
  // in the database keep running, and you get told
  const before = await bankSize()
  try {
    await autoload()
  } catch (err) {
    await recordError({ kind: 'Question bank not loaded', place: 'API start-up (api/content/prompts.json)', err, hint: 'docker compose -f compose.prod.yaml exec api npm run daily -- check' })
    await alert('autoload', {
      what: `api/content/prompts.json didn't load: ${err.message}. The game keeps running on the questions already in the database.`,
      where: 'API start-up, loading api/content/prompts.json',
      todo: 'Run npm run daily -- check on your Mac, fix what it lists, commit, then ./deploy/update.sh',
      look: 'docker compose -f compose.prod.yaml exec api npm run daily -- check',
      blame: 'the last edit to api/content/prompts.json',
    })
  }
  // 📚 to Discord, if the deploy changed the bank
  await bankSize().then((after) => announceBankLoaded(before, after)).catch((err) => console.error('[updates]', err.message))
}
startScheduler()
await startBarns() // friends mode
startLearning() // new answers from what players type, every hour
// feedback that couldn't reach GitHub yet (or arrived before a token was set)
setInterval(
  () =>
    forwardPending().catch((err) => {
      if (hourly('feedback')) recordError({ kind: 'Feedback not sent to GitHub', place: 'feedback forwarding (every minute)', err, hint: 'GITHUB_FEEDBACK_REPO and GITHUB_FEEDBACK_TOKEN in .env' })
      else console.error('[feedback]', err.message)
    }),
  60_000,
)

const port = Number(process.env.PORT) || 3000
app.listen(port, () => {
  console.log(`api listening on :${port}`)
})
