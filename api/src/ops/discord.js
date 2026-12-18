// Messages to your Discord channel: the daily report (report.js) and the
// 🔴 SYSTEM ALERT when something serious breaks. Set DISCORD_WEBHOOK_URL in
// .env (Discord: channel settings > Integrations > Webhooks > New webhook >
// Copy webhook URL). Without it, messages are printed to the log instead.
import { readFileSync } from 'node:fs'

const LIMIT = 2000 // Discord's longest message
const REPEAT_MS = 6 * 60 * 60_000 // the same alert at most every 6 hours
const sentAt = new Map() // alert key -> when it was last sent

/** Splits text into Discord-sized messages, on line breaks where it can. */
export function splitMessage(text, limit = LIMIT) {
  const parts = []
  let part = ''
  for (const line of text.split('\n')) {
    for (let piece = line; ; ) {
      const room = limit - part.length - (part ? 1 : 0)
      if (piece.length <= room) {
        part += (part ? '\n' : '') + piece
        break
      }
      if (part) {
        parts.push(part)
        part = ''
        continue
      }
      parts.push(piece.slice(0, limit))
      piece = piece.slice(limit)
    }
  }
  if (part) parts.push(part)
  return parts
}

/** Posts text to the webhook (or the log). Returns true if Discord took it. */
export async function sendDiscord(text) {
  const url = process.env.DISCORD_WEBHOOK_URL
  const dev = process.env.NODE_ENV === 'production' ? '' : '(dev) '
  if (!url) {
    console.log(`[discord] DISCORD_WEBHOOK_URL is not set, so here instead:\n${dev}${text}`)
    return false
  }
  for (const content of splitMessage(dev + text)) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content, allowed_mentions: { parse: [] } }),
      signal: AbortSignal.timeout(10_000),
    })
    if (!res.ok) throw new Error(`Discord said ${res.status}`)
  }
  return true
}

/** The release running now, written by deploy/update.sh: { commit, subject, author, at }. */
export function release() {
  try {
    return JSON.parse(readFileSync(new URL('../../release.json', import.meta.url), 'utf8'))
  } catch {
    return null
  }
}

function ago(ms) {
  const h = Math.round(ms / 3_600_000)
  return h < 1 ? `${Math.max(1, Math.round(ms / 60_000))} min ago` : `${h} hour${h === 1 ? '' : 's'} ago`
}

/**
 * Who to blame: an update shipped in the last 24 hours is the usual suspect,
 * otherwise the part named in `fallback`.
 */
export function blame(fallback, now = Date.now(), rel = release()) {
  const at = Date.parse(rel?.at ?? '')
  if (at && now - at < 24 * 3_600_000) {
    const update = `the last update (${rel.commit} "${rel.subject}" by ${rel.author}, ${ago(now - at)})`
    return fallback ? `Probably ${update}, otherwise ${fallback}` : `Probably ${update}`
  }
  return fallback || ''
}

/** The 🔴 SYSTEM ALERT message. */
export function formatAlert({ what, where, todo, look, blame: who }) {
  return [
    '🔴 🔴 🔴 🔴 🔴  SYSTEM ALERT 🔴 🔴 🔴 🔴 🔴',
    `- **What happened:** ${what}`,
    `- **Where it happened:** ${where}`,
    `- **What to do about it:** ${todo}`,
    `- **Where to look:** ${look}`,
    ...(who ? [`- **Who to blame:** ${who}`] : []),
  ].join('\n')
}

/**
 * Sends a SYSTEM ALERT, at most once every 6 hours per key, so a problem that
 * lasts doesn't flood the channel. Never throws.
 */
export async function alert(key, details) {
  const last = sentAt.get(key)
  if (last && Date.now() - last < REPEAT_MS) return false
  sentAt.set(key, Date.now())
  try {
    return await sendDiscord(formatAlert({ ...details, blame: blame(details.blame) }))
  } catch (err) {
    console.error('[discord] could not send the alert:', err.message)
    return false
  }
}
