// The link preview picture (og:image): today's first question, so a shared
// link says what today's daily asks instead of showing the same sheep every
// day. index.html points at /api/og/<date>.png (web/Caddyfile fills the date
// in), so apps that keep a preview by its address fetch a new one each day.
// Any name gives today's picture; it's drawn once a day and kept in memory.
import { readFileSync } from 'node:fs'
import { Resvg } from '@resvg/resvg-js'
import { pool } from '../db.js'
import { gameDay } from '../daily/clock.js'

const ASSETS = new URL('../../assets/', import.meta.url)
const FONTS = [new URL('title.ttf', ASSETS), new URL('text.ttf', ASSETS)].map((u) => u.pathname)
const SHEEP = readFileSync(new URL('og-image.png', ASSETS)) // the plain picture (and the fallback)
const FIRST_DAILY = '2026-12-16' // web/src/daily/titles.js

export const dailyNumber = (day) => Math.round((Date.parse(`${day}T12:00:00Z`) - Date.parse(`${FIRST_DAILY}T12:00:00Z`)) / 86400000) + 1

const escape = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

/** Words into lines of at most `max` characters (a word longer than that gets its own line). */
export function wrap(text, max) {
  const lines = []
  let line = ''
  for (const word of String(text).split(/\s+/).filter(Boolean)) {
    if (line && (line + ' ' + word).length > max) {
      lines.push(line)
      line = word
    } else line = line ? `${line} ${word}` : word
  }
  if (line) lines.push(line)
  return lines
}

/** The picture, as SVG: the sheep on the left, the question on the right. */
export function previewSvg({ number, prompt }) {
  // the longer the question, the smaller the words (at most 4 lines)
  let size = 64
  let lines = wrap(prompt, 18)
  for (const [s, max] of [[56, 21], [48, 25], [42, 28], [36, 33]]) {
    if (lines.length <= 3) break
    size = s
    lines = wrap(prompt, max)
  }
  if (lines.length > 4) lines = [...lines.slice(0, 3), `${lines[3]}…`]
  const lineH = Math.round(size * 1.15)
  const top = 300 - ((lines.length - 1) * lineH) / 2
  const sheep = `data:image/png;base64,${SHEEP.toString('base64')}`
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="#fff6d8"/>
  <image x="-260" y="40" width="1040" height="546" xlink:href="${sheep}" image-rendering="optimizeSpeed"/>
  <text x="560" y="110" font-family="KiwiSoda" font-size="44" fill="#2a1d3a">Herd or Stray #${number}</text>
  <rect x="560" y="140" width="150" height="56" fill="#4cbc2c" stroke="#2a1d3a" stroke-width="5"/>
  <text x="635" y="181" text-anchor="middle" font-family="KiwiSoda" font-size="34" fill="#2a1d3a">HERD!</text>
  <text x="632" y="178" text-anchor="middle" font-family="KiwiSoda" font-size="34" fill="#ffffff">HERD!</text>
  <rect x="730" y="140" width="170" height="56" fill="#a05ac0" stroke="#2a1d3a" stroke-width="5"/>
  <text x="815" y="181" text-anchor="middle" font-family="KiwiSoda" font-size="34" fill="#2a1d3a">STRAY!</text>
  <text x="812" y="178" text-anchor="middle" font-family="KiwiSoda" font-size="34" fill="#ffffff">STRAY!</text>
  ${lines.map((l, i) => `<text x="560" y="${Math.round(top + 40 + i * lineH)}" font-family="Pirkkala" font-size="${size}" fill="#2a1d3a">${escape(l)}</text>`).join('\n  ')}
  <text x="560" y="560" font-family="Pirkkala" font-size="32" fill="#6b5a7a">One question, two sides. Play both!</text>
</svg>`
}

export function renderPng(svg) {
  return new Resvg(svg, { font: { fontFiles: FONTS, loadSystemFonts: false, defaultFontFamily: 'Pirkkala' } }).render().asPng()
}

let cached = null // { day, png }

/** Today's picture (the plain sheep if there's no daily today). */
export async function todayPreview(now = new Date()) {
  const day = gameDay(now)
  if (cached?.day === day) return cached.png
  const { rows } = await pool.query(
    `SELECT p.text FROM dailies d JOIN daily_prompts dp ON dp.day = d.day JOIN prompts p ON p.id = dp.prompt_id
     WHERE d.day = $1 AND d.status = 'live' ORDER BY dp.position LIMIT 1`,
    [day],
  )
  if (!rows[0]) return SHEEP // not cached: it may go live any minute
  const png = renderPng(previewSvg({ number: dailyNumber(day), prompt: rows[0].text }))
  cached = { day, png }
  return png
}

/** GET /api/og/<anything>.png */
export async function ogRoute(_req, res, next) {
  try {
    const png = await todayPreview()
    res.set('Content-Type', 'image/png')
    res.set('Cache-Control', 'public, max-age=3600')
    res.set('Cross-Origin-Resource-Policy', 'cross-origin') // the apps that show previews fetch it from elsewhere
    res.send(png)
  } catch (err) {
    next(err)
  }
}
