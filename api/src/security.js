// Everything that protects the API, in one place (see docs/backend.md,
// "Security"). index.js puts these in front of the routes.
import helmet from 'helmet'
import { rateLimit } from 'express-rate-limit'
import { requestFailed } from './ops/errors.js'

/**
 * How many proxies sit in front of the API and add their own entry to
 * X-Forwarded-For, so req.ip is the player's real address (rate limits key on
 * it). 0 = none (the default). Set it to the exact number: too high lets a
 * player fake their address, too low makes everyone share one limit.
 */
export const trustProxy = () => {
  const n = Number(process.env.TRUST_PROXY)
  return Number.isInteger(n) && n > 0 ? n : false
}

// Security headers on every reply (no sniffing file types, no framing, etc).
// The API only sends JSON, so its content policy allows nothing at all.
export const headers = helmet({
  contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
})

const common = (windowMs, limit, message) => ({
  windowMs,
  limit,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: message },
})
const limit = (windowMs, limit, message, skip) => rateLimit({ ...common(windowMs, limit, message), skip })

// Per address. Generous for a person playing, tight for a script.
export const limits = {
  // every API request (friends mode has its own, below)
  all: limit(60_000, 240, 'Too many requests. Slow down a little!', (req) => req.path.startsWith('/barn')),
  // friends mode: a room of phones on the same Wi-Fi shares one address, and
  // each one keeps a request open for live updates
  barn: limit(60_000, 1500, 'Too many requests. Slow down a little!'),
  // new barns
  barns: limit(60 * 60_000, 30, "That's a lot of barns! Try again in a little while."),
  // guesses: a fast typist manages maybe one every two seconds
  answers: limit(60_000, 60, 'Too many guesses at once. Take a breath!'),
  // new unlimited rounds (each player is also capped at 60 an hour)
  rounds: limit(60 * 60_000, 120, "That's a lot of rounds! Take a breather and try again soon."),
  // feedback form (each player is also capped at 5 a day)
  feedback: limit(60 * 60_000, 10, 'Thanks! Please wait a bit before sending more.'),
  // the stats dashboard: only failed requests count, so guessing the password
  // is slow but going through a long list of refused guesses isn't
  stats: rateLimit({ ...common(15 * 60_000, 60, 'Too many tries. Please wait a few minutes.'), skipSuccessfulRequests: true }),
  // deleting data
  delete: limit(15 * 60_000, 5, 'Too many tries. Please wait a few minutes.'),
}

/** Unknown /api paths: a plain JSON 404, not Express's HTML page. */
export function notFound(_req, res) {
  res.status(404).json({ error: 'Not found' })
}

/**
 * The last stop for errors (bad JSON, a body that's too big, bugs): log the
 * details on the server, tell the player only what went wrong in general.
 * Express's own handler would send the stack trace when NODE_ENV isn't set.
 */
// eslint-disable-next-line no-unused-vars
export function errors(err, req, res, _next) {
  const status = Number.isInteger(err.status) && err.status >= 400 && err.status < 500 ? err.status : 500
  if (status === 500) requestFailed(req, err)
  res.status(status).json({ error: status === 500 ? 'Something went wrong' : 'Bad request' })
}
