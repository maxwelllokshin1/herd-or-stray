import { readFile } from 'node:fs/promises'
import { pool, withTx } from './db.js'
import { readBank, syncBank } from './daily/content.js'

export async function migrate() {
  const sql = await readFile(new URL('./schema.sql', import.meta.url), 'utf8')
  await pool.query(sql)
}

/**
 * DAILY_AUTOLOAD=1: load content/prompts.json into the database on start, so
 * editing it and restarting is enough. (Otherwise: npm run daily -- sync.)
 */
export async function autoload() {
  const bank = await readBank()
  await withTx((c) => syncBank(c, bank))
  console.log(`[daily] loaded ${bank.length} prompts`)
}
