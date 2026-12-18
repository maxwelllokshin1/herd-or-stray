import express from 'express'
import { pool } from './db.js'
import { migrate, autoload } from './setup.js'
import { dailyRoutes, unlimitedRoutes, playerRoutes, feedbackRoutes } from './daily/routes.js'
import { forwardPending } from './feedback/feedback.js'
import { startScheduler } from './daily/service.js'
import { errors, headers, limits, notFound, trustProxy } from './security.js'

const app = express()
app.disable('x-powered-by') // don't advertise what the server runs
app.set('trust proxy', trustProxy())
app.use(headers)
app.use('/api', limits.all)
app.use(express.json({ limit: '10kb' })) // requests are tiny; refuse big bodies

app.get('/api/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1')
    res.json({ ok: true, db: 'up' })
  } catch (err) {
    console.error('[health]', err.message)
    res.status(503).json({ ok: false, db: 'down' })
  }
})

app.use(['/api/daily/answer', '/api/unlimited/answer'], limits.answers)
app.use('/api/unlimited/new', limits.rounds)
app.use('/api/player/delete', limits.delete)
app.use('/api/feedback', limits.feedback)
app.use('/api/daily', dailyRoutes)
app.use('/api/unlimited', unlimitedRoutes)
app.use('/api/player', playerRoutes)
app.use('/api/feedback', feedbackRoutes)
app.use('/api', notFound)
app.use(errors)

await migrate()
if (process.env.DAILY_AUTOLOAD === '1') await autoload()
startScheduler()
// feedback that couldn't reach GitHub yet (or arrived before a token was set)
setInterval(() => forwardPending().catch((err) => console.error('[feedback]', err.message)), 60_000)

const port = Number(process.env.PORT) || 3000
app.listen(port, () => {
  console.log(`api listening on :${port}`)
})
