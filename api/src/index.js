import express from 'express'
import { pool } from './db.js'
import { migrate, autoload } from './setup.js'
import { dailyRoutes, unlimitedRoutes, playerRoutes } from './daily/routes.js'
import { startScheduler } from './daily/service.js'

const app = express()
app.use(express.json())

app.get('/api/health', async (_req, res) => {
  try {
    const { rows } = await pool.query('SELECT now() AS time')
    res.json({ ok: true, db: 'up', time: rows[0].time })
  } catch (err) {
    res.status(503).json({ ok: false, db: 'down', error: err.message })
  }
})

app.use('/api/daily', dailyRoutes)
app.use('/api/unlimited', unlimitedRoutes)
app.use('/api/player', playerRoutes)

await migrate()
if (process.env.DAILY_AUTOLOAD === '1') await autoload()
startScheduler()

const port = Number(process.env.PORT) || 3000
app.listen(port, () => {
  console.log(`api listening on :${port}`)
})
