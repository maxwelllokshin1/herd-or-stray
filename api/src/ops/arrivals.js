// Where new players come from (the stats page shows it). A new device sends
// this once, on its first visit: the ?ref= tag of the link it came in on (or
// 'share' / 'invite' for links the game makes), and the host name of the site
// that linked to it. Nothing else about the visit is kept.
import { pool } from '../db.js'

/** A tag: lowercase letters, digits, - and _, at most 32. */
export const cleanSource = (s) =>
  String(s ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, 32) || 'direct'

/** A host name only (never a full address, which could carry someone's details). */
export function cleanReferrer(r) {
  const text = String(r ?? '').trim()
  if (!text) return ''
  try {
    const host = new URL(text.includes('://') ? text : `https://${text}`).hostname.toLowerCase()
    return /^[a-z0-9.-]{1,100}$/.test(host) ? host : ''
  } catch {
    return ''
  }
}

/** Saves where a player came from, the first time only. */
export async function recordArrival({ playerId, source, referrer }, site = process.env.SITE_DOMAIN) {
  let src = cleanSource(source)
  let ref = cleanReferrer(referrer)
  if (site && (ref === site || ref === `www.${site}`)) ref = '' // from the game itself
  // no tag: name it after the site that linked here, if any
  if (src === 'direct' && ref) src = ref.replace(/^(www|m|old|l|lm|out)\./, '').split('.').slice(-2, -1)[0] || 'direct'
  await pool.query('INSERT INTO arrivals (player_id, source, referrer) VALUES ($1, $2, $3) ON CONFLICT (player_id) DO NOTHING', [playerId, src, ref])
  return { ok: true }
}
