// Every problem the server runs into is logged and saved in server_errors, so
// the daily Discord report can list them. Errors that break the game for
// players also send a 🔴 SYSTEM ALERT (discord.js).
import { pool } from '../db.js'
import { alert } from './discord.js'

export const LOGS = 'docker compose -f compose.prod.yaml logs api --since 24h'

/** Logs and saves one problem. Never throws. */
export async function recordError({ kind, place, err, hint = LOGS }) {
  const message = String(err?.message ?? err ?? '').slice(0, 500)
  console.error(`[${place}] ${kind}:`, err)
  try {
    await pool.query('INSERT INTO server_errors (kind, place, message, hint) VALUES ($1, $2, $3, $4)', [kind, place, message, hint])
  } catch {
    // the database itself may be what's broken: the log line above still has it
  }
}

// ---- requests that fail -----------------------------------------------------

const SPIKE = { count: 20, windowMs: 10 * 60_000 } // this many 500s in 10 minutes = alert
let recent = []

/** A request that crashed (a 500). Alerts when many crash at once. */
export function requestFailed(req, err) {
  const place = `${req.method} ${req.baseUrl ?? ''}${req.path ?? ''}`.replace(/\s+$/, '')
  recordError({ kind: 'Request failed', place, err, hint: `${LOGS} | grep -B2 -A12 "${req.path ?? ''}"` })
  const now = Date.now()
  recent = [...recent.filter((t) => now - t < SPIKE.windowMs), now]
  if (recent.length >= SPIKE.count) {
    alert('request-spike', {
      what: `${recent.length} player requests crashed in the last 10 minutes (latest: ${err?.message ?? err})`,
      where: `The API, latest at ${place}`,
      todo: 'Read the error in the logs. If it started after an update, roll back: git checkout <previous commit> && ./deploy/update.sh',
      look: LOGS,
      blame: 'a bug in the API code',
    })
  }
}
