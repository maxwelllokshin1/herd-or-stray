// A very plain stats page: who's playing right now, players hour by hour
// today (and yesterday, to compare), and the numbers the daily Discord report
// sends. At https://<your site>/api/stats, behind a password.
//
// Off unless DASHBOARD_PASSWORD is set (in .env on the server). The browser
// asks for it: any username, that password.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { Router } from 'express'
import { pool } from '../db.js'
import { DAILY_TZ, addDays, gameDay } from '../daily/clock.js'
import { gatherReport } from './report.js'

const LIVE_MINUTES = 5 // "playing now" = did something in the last 5 minutes
const REPORT_CACHE_MS = 5 * 60_000 // the Discord numbers barely change: worked out every 5 minutes

const hash = (s) => createHash('sha256').update(String(s)).digest()

/** Basic auth against DASHBOARD_PASSWORD; with none set, the page doesn't exist. */
function guard(req, res, next) {
  const password = process.env.DASHBOARD_PASSWORD
  if (!password) return res.status(404).json({ error: 'Not found' })
  const [scheme, encoded] = (req.get('authorization') ?? '').split(' ')
  const given = scheme === 'Basic' && encoded ? Buffer.from(encoded, 'base64').toString().split(':').slice(1).join(':') : null
  if (given !== null && timingSafeEqual(hash(given), hash(password))) return next()
  res.set('WWW-Authenticate', 'Basic realm="Herd or Stray stats", charset="UTF-8"')
  res.status(401).send('Password needed')
}

// everything a player does, with when and in which mode (newer than $1)
const ACTIVITY = `
  SELECT p.player_id, pa.opened_at AS at, 'daily' AS mode FROM play_answers pa JOIN plays p ON p.id = pa.play_id
    WHERE NOT p.preview AND pa.opened_at > $1
  UNION ALL SELECT p.player_id, pa.locked_at, 'daily' FROM play_answers pa JOIN plays p ON p.id = pa.play_id
    WHERE NOT p.preview AND pa.locked_at > $1
  UNION ALL SELECT player_id, started_at, 'daily' FROM plays WHERE NOT preview AND started_at > $1
  UNION ALL SELECT r.player_id, q.opened_at, 'unlimited' FROM unlimited_questions q JOIN unlimited_rounds r ON r.id = q.round_id
    WHERE q.opened_at > $1
  UNION ALL SELECT r.player_id, q.locked_at, 'unlimited' FROM unlimited_questions q JOIN unlimited_rounds r ON r.id = q.round_id
    WHERE q.locked_at > $1
  UNION ALL SELECT player_id, created_at, 'unlimited' FROM unlimited_rounds WHERE created_at > $1
  UNION ALL SELECT player_id, created_at, 'flock' FROM barn_tallies WHERE created_at > $1`

/** The numbers on the page. `flock` is the live friends-mode rooms (barns.live()). */
export async function gatherStats({ flock = { rooms: 0, players: [] }, now = new Date() } = {}) {
  const q = (sql, args) => pool.query(sql, args).then((r) => r.rows)
  const today = gameDay(now)
  const yesterday = addDays(today, -1)

  // playing now: anyone who did something in the last few minutes, plus
  // everyone sitting in a flock (they may be waiting between questions)
  const since = new Date(now.getTime() - LIVE_MINUTES * 60_000)
  const recent = await q(`SELECT DISTINCT player_id, mode FROM (${ACTIVITY}) a`, [since])
  const byMode = { daily: new Set(), unlimited: new Set(), flock: new Set(flock.players) }
  for (const r of recent) byMode[r.mode].add(r.player_id)
  const everyone = new Set([...byMode.daily, ...byMode.unlimited, ...byMode.flock])

  // midnight (in the daily's time zone) at the start of yesterday and today
  const [{ fromYesterday, fromToday }] = await q(
    `SELECT ($1::date::timestamp AT TIME ZONE $3) AS "fromYesterday", ($2::date::timestamp AT TIME ZONE $3) AS "fromToday"`,
    [yesterday, today, DAILY_TZ],
  )

  // players hour by hour, yesterday and today, in the daily's time zone
  const hours = await q(
    `SELECT to_char(at AT TIME ZONE $2, 'YYYY-MM-DD') AS day, extract(hour FROM at AT TIME ZONE $2)::int AS hour,
            count(DISTINCT player_id)::int AS players
     FROM (${ACTIVITY}) a GROUP BY 1, 2`,
    [fromYesterday, DAILY_TZ],
  )
  const perHour = (day) => Array.from({ length: 24 }, (_, h) => hours.find((r) => r.day === day && r.hour === h)?.players ?? 0)

  const [todaySoFar] = await q(
    `SELECT
       (SELECT count(DISTINCT player_id)::int FROM (${ACTIVITY}) a) AS players,
       (SELECT count(*)::int FROM play_answers pa JOIN plays p ON p.id = pa.play_id
        WHERE p.day = $2 AND NOT p.preview AND pa.answer_id IS NOT NULL) AS answers,
       (SELECT count(*)::int FROM unlimited_rounds WHERE (created_at AT TIME ZONE $3)::date = $2) AS rounds`,
    [fromToday, today, DAILY_TZ],
  )

  return {
    now: now.getTime(),
    timeZone: DAILY_TZ,
    today,
    live: {
      total: everyone.size,
      daily: byMode.daily.size,
      unlimited: byMode.unlimited.size,
      flock: byMode.flock.size,
      rooms: flock.rooms,
      minutes: LIVE_MINUTES,
    },
    hours: { today: perHour(today), yesterday: perHour(yesterday), now: hourIn(now) },
    todaySoFar,
    report: await reportCached(now),
  }
}

const hourIn = (at) => Number(at.toLocaleString('en-US', { hour: 'numeric', hourCycle: 'h23', timeZone: DAILY_TZ }))

let cached = null
async function reportCached(now) {
  if (cached && now.getTime() - cached.at < REPORT_CACHE_MS) return cached.report
  const r = await gatherReport({ ...process.env, GAME_UP: '1' }, now)
  const report = {
    todayStatus: r.todayStatus,
    planned: r.planned,
    planAhead: r.planAhead,
    repeats: r.repeats.length,
    yesterday: r.stats,
    learned: r.learned.length,
    unused: r.unused,
    errors: r.errors.slice(0, 8).map((e) => ({ kind: e.kind, place: e.place, times: e.times })),
    errorTotal: r.errors.reduce((t, e) => t + e.times, 0),
  }
  cached = { at: now.getTime(), report }
  return report
}

/** /api/stats (the page) and /api/stats/data (its numbers). */
export function statsRoutes(liveFlock) {
  const router = Router()
  router.use(guard)
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store')
    next()
  })
  router.get('/data', async (_req, res, next) => {
    try {
      res.json(await gatherStats({ flock: liveFlock() }))
    } catch (err) {
      next(err)
    }
  })
  router.get('/', (_req, res) => {
    const nonce = randomBytes(16).toString('base64')
    res.set(
      'Content-Security-Policy',
      `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; frame-ancestors 'none'`,
    )
    res.type('html').send(PAGE.replaceAll('{{nonce}}', nonce))
  })
  return router
}

const PAGE = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Herd or Stray stats</title>
<style nonce="{{nonce}}">
  body { font: 15px/1.4 system-ui, sans-serif; margin: 0; padding: 20px; background: #f6f3ea; color: #2a1d3a; }
  main { max-width: 760px; margin: 0 auto; display: grid; gap: 14px; }
  h1 { font-size: 20px; margin: 0; }
  h2 { font-size: 13px; text-transform: uppercase; letter-spacing: .05em; color: #6b6178; margin: 0 0 8px; }
  .card { background: #fff; border: 1px solid #e2dccd; border-radius: 8px; padding: 14px 16px; }
  .big { font-size: 44px; font-weight: 700; line-height: 1; }
  .row { display: flex; flex-wrap: wrap; gap: 8px 24px; }
  .stat b { display: block; font-size: 22px; }
  .stat span, .muted { color: #6b6178; font-size: 13px; }
  .bad { color: #c0392b; } .warn { color: #b7791f; } .good { color: #2f855a; }
  svg { width: 100%; height: auto; display: block; }
  .bar { fill: #5a9e3a; } .bar.ghost { fill: #d9d3c3; } .bar.now { fill: #ff8a00; }
  .axis { fill: #6b6178; font-size: 10px; }
  .legend i { display: inline-block; width: 10px; height: 10px; margin: 0 4px 0 12px; vertical-align: -1px; }
  .legend .t { background: #5a9e3a; } .legend .y { background: #d9d3c3; }
  ul { margin: 0; padding-left: 18px; }
  .chart { position: relative; }
  .hit { fill: transparent; cursor: default; }
  .hit.on { fill: rgba(42, 29, 58, .06); }
  .tip { position: absolute; pointer-events: none; background: #2a1d3a; color: #fff; font-size: 13px; line-height: 1.35;
         padding: 6px 9px; border-radius: 6px; white-space: nowrap; transform: translate(-50%, calc(-100% - 8px)); }
  .tip b { display: block; font-size: 12px; color: #d9d3c3; font-weight: 600; }
  .tip[hidden] { display: none; }
</style>
</head>
<body>
<main>
  <div class="row"><h1>Herd or Stray</h1><span class="muted" id="updated"></span></div>
  <section class="card">
    <h2>Playing now</h2>
    <div class="big" id="live">–</div>
    <div class="row muted" id="liveSplit"></div>
  </section>
  <section class="card">
    <h2>Players each hour <span class="legend"><i class="t"></i>today<i class="y"></i>yesterday</span></h2>
    <div class="chart">
      <svg id="chart" viewBox="0 0 480 150" role="img" aria-label="Players each hour"></svg>
      <div class="tip" id="tip" hidden></div>
    </div>
  </section>
  <section class="card">
    <h2>Today so far</h2>
    <div class="row" id="today"></div>
  </section>
  <section class="card">
    <h2>Yesterday (as in the Discord report)</h2>
    <div class="row" id="yesterday"></div>
  </section>
  <section class="card">
    <h2>Health (as in the Discord report)</h2>
    <ul id="health"></ul>
  </section>
</main>
<script nonce="{{nonce}}">
const $ = (id) => document.getElementById(id)
const n = (x) => Number(x).toLocaleString('en-US')
const el = (tag, attrs = {}, text) => { // (no style attributes: the page's content policy blocks them)
  const e = document.createElementNS(['svg', 'rect', 'text', 'g', 'title'].includes(tag) ? 'http://www.w3.org/2000/svg' : 'http://www.w3.org/1999/xhtml', tag)
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v)
  if (text !== undefined) e.textContent = text
  return e
}
const stat = (value, label) => { const d = el('div', { class: 'stat' }); d.append(el('b', {}, n(value)), el('span', {}, label)); return d }
const li = (text, cls = '') => el('li', { class: cls }, text)

const hourName = (h) => (h % 12 || 12) + (h < 12 ? ' AM' : ' PM')
const players = (v) => n(v) + ' player' + (v === 1 ? '' : 's')
let hovered = null // the hour under the pointer (kept across refreshes)

// the box over the chart: which hour, and how many played then
function showTip(h, data) {
  const tip = $('tip'), svg = $('chart')
  for (const r of svg.querySelectorAll('.hit')) r.classList.toggle('on', Number(r.dataset.h) === h)
  if (h === null) { tip.hidden = true; return }
  const { today, yesterday, now } = data
  tip.replaceChildren(
    el('b', {}, hourName(h) + ' to ' + hourName((h + 1) % 24)),
    el('div', {}, 'Today: ' + (h > now ? 'not yet' : players(today[h]) + (h === now ? ' so far' : ''))),
    el('div', {}, 'Yesterday: ' + players(yesterday[h])),
  )
  tip.hidden = false
  // above the taller bar of the two, kept inside the chart
  const box = svg.getBoundingClientRect(), scale = box.width / 480
  const r = svg.querySelector('.hit[data-h="' + h + '"]')
  const x = (Number(r.getAttribute('x')) + Number(r.getAttribute('width')) / 2) * scale
  const top = Math.min(...[...svg.querySelectorAll('[data-bar="' + h + '"]')].map((b) => Number(b.getAttribute('y')))) * scale
  const half = tip.offsetWidth / 2
  tip.style.left = Math.max(half, Math.min(box.width - half, x)) + 'px'
  tip.style.top = Math.max(tip.offsetHeight + 8, top) + 'px'
}

function chart(data) {
  const { today, yesterday, now } = data
  const svg = $('chart'); svg.replaceChildren()
  const W = 480, H = 150, top = 10, bottom = 18, left = 22
  const max = Math.max(1, ...today, ...yesterday)
  const step = (W - left) / 24, bw = step * 0.42
  const y = (v) => H - bottom - (v / max) * (H - top - bottom)
  svg.append(el('text', { x: 0, y: top + 8, class: 'axis' }, n(max)), el('text', { x: 0, y: H - bottom, class: 'axis' }, '0'))
  for (let h = 0; h < 24; h++) {
    const x = left + h * step
    const g = el('g')
    // the whole column answers the pointer, so even an empty hour shows its numbers
    const hit = el('rect', { class: 'hit', x, y: top, width: step, height: H - top - bottom, 'data-h': h })
    g.append(hit)
    g.append(el('rect', { class: 'bar ghost', x: x + 1, y: y(yesterday[h]), width: bw, height: H - bottom - y(yesterday[h]), 'data-bar': h }))
    if (h <= now) g.append(el('rect', { class: 'bar' + (h === now ? ' now' : ''), x: x + 1 + bw, y: y(today[h]), width: bw, height: H - bottom - y(today[h]), 'data-bar': h }))
    g.addEventListener('pointerenter', () => { hovered = h; showTip(h, data) })
    g.addEventListener('pointerdown', () => { hovered = h; showTip(h, data) }) // a tap, on a phone
    svg.append(g)
    if (h % 3 === 0) svg.append(el('text', { x: x + 1, y: H - 4, class: 'axis' }, h === 0 ? '12a' : h < 12 ? h + 'a' : h === 12 ? '12p' : (h - 12) + 'p'))
  }
  svg.onpointerleave = (e) => { if (e.pointerType === 'mouse') { hovered = null; showTip(null, data) } }
  if (hovered !== null) showTip(hovered, data) // a refresh while hovering: the box stays, with the new numbers
}

async function load() {
  try {
    const res = await fetch('/api/stats/data', { cache: 'no-store' })
    if (!res.ok) throw new Error(res.status)
    const s = await res.json()
    $('live').textContent = n(s.live.total)
    $('liveSplit').replaceChildren(
      el('span', {}, n(s.live.daily) + ' daily'), el('span', {}, n(s.live.unlimited) + ' unlimited'),
      el('span', {}, n(s.live.flock) + ' in ' + n(s.live.rooms) + ' flock' + (s.live.rooms === 1 ? '' : 's')),
      el('span', {}, '(active in the last ' + s.live.minutes + ' min)'))
    chart(s.hours)
    $('today').replaceChildren(stat(s.todaySoFar.players, 'players'), stat(s.todaySoFar.answers, 'daily answers'), stat(s.todaySoFar.rounds, 'unlimited rounds'))
    const r = s.report
    $('yesterday').replaceChildren(stat(r.yesterday.players, 'played'), stat(r.yesterday.answers, 'daily answers'), stat(r.yesterday.rounds, 'unlimited rounds'), stat(r.learned, 'answers learned (24h)'))
    const unused = r.unused.herd + r.unused.stray, days = Math.floor(Math.min(r.unused.herd, r.unused.stray) / 2.5)
    $('health').replaceChildren(
      li("Today's daily: " + r.todayStatus, r.todayStatus === 'live' ? 'good' : 'bad'),
      li(r.planned + ' of the next ' + r.planAhead + ' days planned', r.planned < r.planAhead ? 'warn' : 'good'),
      li(r.repeats ? r.repeats + ' repeating question(s) coming' : 'No repeating questions', r.repeats ? 'warn' : 'good'),
      li('Questions never used: ' + n(unused) + ' (~' + n(days) + ' days left)', days < 10 ? 'bad' : days < 50 ? 'warn' : 'good'),
      li('Errors in the last 24h: ' + n(r.errorTotal), r.errorTotal ? 'warn' : 'good'),
      ...r.errors.map((e) => li(e.kind + ' ×' + e.times + ' · ' + e.place, 'muted')))
    $('updated').textContent = 'updated ' + new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' }) + ' · times in ' + s.timeZone
  } catch (err) {
    $('updated').textContent = "couldn't refresh (" + err.message + '), trying again…'
  }
}
load()
setInterval(load, 30000)
</script>
</body>
</html>`
