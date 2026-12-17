import { readFile } from 'node:fs/promises'
import { pool, withTx } from './db.js'
import { gameDay } from './daily/clock.js'
import { checkDaily, lastRunFor, listDailyFiles, readBank, runDays, scheduleDay, syncBank } from './daily/content.js'

export async function migrate() {
  const sql = await readFile(new URL('./schema.sql', import.meta.url), 'utf8')
  await pool.query(sql)
}

/**
 * Dev convenience (DAILY_AUTOLOAD=1): load the prompt bank and schedule every
 * day file from today on that passes its checks, so editing content/ and
 * restarting is enough. Days that fail are skipped and logged.
 */
export async function autoload() {
  const bank = await readBank()
  const today = gameDay()
  await withTx(async (c) => {
    await syncBank(c, bank)
    const runs = await runDays(c)
    for (const day of await listDailyFiles()) {
      if (day < today) continue
      const { daily, problems } = await checkDaily(day, { bank, lastRun: lastRunFor(day, runs) })
      if (problems.length) {
        console.warn(`[daily] not scheduling ${day}:\n  ${problems.join('\n  ')}`)
        continue
      }
      const r = await scheduleDay(c, daily)
      if (!r.ok) console.log(`[daily] ${r.reason}, left as is`)
    }
  })
  console.log('[daily] content loaded')
}
