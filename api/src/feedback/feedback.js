// The in-game feedback form: saves each message, filters spam (spam.js), and
// forwards the good ones to GitHub Actions with a repository_dispatch event.
// The workflow in .github/workflows/feedback.yml turns each one into an issue.
//
// Settings (in .env next to compose.yaml, never committed):
//   GITHUB_FEEDBACK_REPO   owner/name of the repo with the workflow
//   GITHUB_FEEDBACK_TOKEN  fine-grained token for that repo only, with
//                          "Contents: Read and write" (needed for dispatches)
// Without them, feedback is still saved (status 'pending') and is sent once
// they're set: the minute timer retries.
//
// Only the kind and the message are sent. Never the player's name or ID.
import { pool, withTx } from '../db.js'
import { GameError } from '../daily/service.js'
import { readBlocked } from '../daily/content.js'
import { KINDS, MAX_LENGTH, MIN_LENGTH, cleanMessage, spamCheck } from './spam.js'

const PER_PLAYER_PER_DAY = 5
const MAX_ATTEMPTS = 5

export async function submitFeedback({ playerId, kind, message, website, elapsedMs }) {
  const text = cleanMessage(message)
  if (!KINDS.includes(kind)) throw new GameError(400, 'Pick what kind of feedback this is.')
  if (text.length < MIN_LENGTH) throw new GameError(400, 'Tell us a little more.')
  if (text.length > MAX_LENGTH) throw new GameError(400, `Please keep it under ${MAX_LENGTH} characters.`)

  let { status, reason } = spamCheck({
    message: text,
    honeypot: String(website ?? ''),
    elapsedMs: Number(elapsedMs),
    blocked: await readBlocked(),
  })

  const id = await withTx(async (c) => {
    const { rows: recent } = await c.query(
      `SELECT count(*)::int AS n FROM feedback WHERE player_id = $1 AND created_at > now() - interval '1 day'`,
      [playerId],
    )
    if (recent[0].n >= PER_PLAYER_PER_DAY) throw new GameError(429, "Thanks for all the feedback! You can send more tomorrow.")
    // the same message again (from anyone) within a week is a repeat
    if (status !== 'spam') {
      const { rows: dupes } = await c.query(
        `SELECT 1 FROM feedback WHERE lower(message) = lower($1) AND created_at > now() - interval '7 days' LIMIT 1`,
        [text],
      )
      if (dupes.length) ({ status, reason } = { status: 'spam', reason: 'repeat' })
    }
    const { rows } = await c.query(
      'INSERT INTO feedback (player_id, kind, message, status, reason) VALUES ($1, $2, $3, $4, $5) RETURNING id',
      [playerId, kind, text, status, reason],
    )
    return rows[0].id
  })

  if (status === 'pending') forward(id).catch(() => {}) // in the background; the timer retries failures
  return { ok: true }
}

const configured = () => !!(process.env.GITHUB_FEEDBACK_TOKEN && /^[\w.-]+\/[\w.-]+$/.test(process.env.GITHUB_FEEDBACK_REPO ?? ''))

/** Sends one pending message to GitHub. Claims it first so two servers can't both send it. */
async function forward(id) {
  if (!configured()) return false
  const { rows } = await pool.query(
    `UPDATE feedback SET attempts = attempts + 1
     WHERE id = $1 AND status = 'pending' AND attempts < $2 RETURNING id, kind, message, created_at`,
    [id, MAX_ATTEMPTS],
  )
  const row = rows[0]
  if (!row) return false
  const res = await fetch(`https://api.github.com/repos/${process.env.GITHUB_FEEDBACK_REPO}/dispatches`, {
    method: 'POST',
    headers: {
      accept: 'application/vnd.github+json',
      authorization: `Bearer ${process.env.GITHUB_FEEDBACK_TOKEN}`,
      'x-github-api-version': '2022-11-28',
      'user-agent': 'herd-or-stray-feedback',
    },
    body: JSON.stringify({
      event_type: 'feedback',
      client_payload: { id: row.id, kind: row.kind, message: row.message, sent: row.created_at },
    }),
    signal: AbortSignal.timeout(10_000),
  })
  if (res.status !== 204) {
    // 401/403/404 mean the token or repo setting is wrong, not this message:
    // give the try back so it's sent once the setup is fixed
    const setup = [401, 403, 404].includes(res.status)
    if (setup) await pool.query('UPDATE feedback SET attempts = attempts - 1 WHERE id = $1', [row.id])
    console.error(
      `[feedback] GitHub said ${res.status} for #${row.id}` + // never log the message itself
        (setup ? ': check GITHUB_FEEDBACK_REPO and that the token has access to it (Contents: read and write)' : ''),
    )
    return false
  }
  await pool.query(`UPDATE feedback SET status = 'sent', sent_at = now() WHERE id = $1`, [row.id])
  return true
}

/**
 * Called by the minute timer: drops spam older than 90 days (the privacy
 * notice promises this), then sends anything still waiting (e.g. GitHub was down).
 */
export async function forwardPending() {
  await pool.query(`DELETE FROM feedback WHERE status = 'spam' AND created_at < now() - interval '90 days'`)
  if (!configured()) return []
  const { rows } = await pool.query(
    `SELECT id FROM feedback WHERE status = 'pending' AND attempts < $1 ORDER BY id LIMIT 20`,
    [MAX_ATTEMPTS],
  )
  const sent = []
  for (const { id } of rows) if (await forward(id).catch(() => false)) sent.push(id)
  return sent
}
