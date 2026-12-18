// The spam filter for the feedback form. Pure (no database), so it's tested in
// api/test/feedback.test.js. Three outcomes:
//   pending  looks like a person: forward it
//   held     probably a person, but has a link or a blocked word: keep it for
//            a human to read, never forward it automatically
//   spam     bot signals: keep it marked, never forward it
//
// The player always sees "Thanks!", whatever the outcome, so a bot learns
// nothing about what got caught.
import { normalize } from '../daily/text.js'

export const KINDS = ['idea', 'bug', 'question', 'other']
export const MIN_LENGTH = 5
export const MAX_LENGTH = 1000
export const MIN_FILL_MS = 3000 // nobody reads the form and types a message in under 3 seconds

const LINK = /\bhttps?:\/\/|\bwww\.|\b[a-z0-9-]+\.(?:com|net|org|io|ru|xyz|top|info|biz|shop|link|click)\b/gi
const IS_LINK = new RegExp(LINK.source, 'i') // without g, so .test() keeps no state

/** Cleans what the player typed: no control characters, tidy spaces. */
export function cleanMessage(text) {
  return String(text ?? '')
    .normalize('NFC')
    .replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '') // keep \t and \n
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/**
 * message: already cleaned. honeypot: the hidden "website" field (people never
 * see it, bots fill it in). elapsedMs: how long the form was open.
 * blocked: normalized words from content/blocked-words.txt.
 */
export function spamCheck({ message, honeypot, elapsedMs, blocked = [] }) {
  if (honeypot) return { status: 'spam', reason: 'hidden field filled' }
  if (!Number.isFinite(elapsedMs) || elapsedMs < MIN_FILL_MS) return { status: 'spam', reason: 'sent too fast' }

  const links = message.match(LINK)?.length ?? 0
  if (links >= 2) return { status: 'spam', reason: 'several links' }
  if (/(.)\1{9,}/u.test(message)) return { status: 'spam', reason: 'repeated characters' }
  if (message.split(/\s+/).some((w) => w.length > 40 && !IS_LINK.test(w))) return { status: 'spam', reason: 'gibberish' }
  const chars = message.replace(/\s/g, '')
  const letters = chars.match(/\p{L}/gu)?.length ?? 0
  if (letters / chars.length < 0.5) return { status: 'spam', reason: 'mostly symbols' }

  if (links === 1) return { status: 'held', reason: 'has a link' }
  const words = ` ${normalize(message)} `
  const bad = blocked.find((b) => words.includes(` ${b} `))
  if (bad) return { status: 'held', reason: 'blocked word' }
  return { status: 'pending', reason: null }
}
