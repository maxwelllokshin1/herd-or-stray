// Pretend friends for trying party mode on your own computer. Host a game in
// the browser, then with its code:
//
//   docker compose exec api npm run bots -- ABCD      3 friends
//   docker compose exec api npm run bots -- ABCD 5    up to 8
//
// They pick colours, answer both sides of every card, like answers, face the
// wolf (and send their dogs to guard whoever he's after), and now and then one
// runs out of time. Ctrl-C (or leaving the room) sends them home. They only ever talk to this machine: their answers add to
// the counts, which the real game doesn't need.
import { readBank } from '../src/daily/content.js'

const API = `http://127.0.0.1:${process.env.PORT || 3001}/api/barn`
const NAMES = ['Dolly', 'Shaun', 'Bo Peep', 'Woolma', 'Lambert', 'Baabara', 'Clover', 'Ramsey']
const COLORS = ['pink', 'sky', 'mint', 'butter', 'lilac', 'peach', 'cocoa', 'berry']

const DOGS = [
  { name: 'Bran', coat: 'merle', ears: 'floppy', eyes: 'blue', neck: 'bandana', colour: 'blue' },
  { name: 'Biscuit', coat: 'sable', ears: 'tipped', eyes: 'brown', neck: 'collar', colour: 'green' },
  { name: 'Moss', coat: 'tricolour', ears: 'pricked', eyes: 'amber', neck: 'bandana', colour: 'purple' },
  { name: 'Rua', coat: 'red', ears: 'floppy', eyes: 'amber', neck: 'collar', colour: 'orange' },
  { name: 'Fia', coat: 'cream', ears: 'tipped', eyes: 'brown', neck: 'bandana', colour: 'pink' },
  { name: 'Finn', coat: 'grey', ears: 'pricked', eyes: 'blue', neck: 'collar', colour: 'red' },
  { name: 'Pepper', coat: 'heeler', ears: 'pricked', eyes: 'brown', neck: 'none' },
  { name: 'Maeve', coat: 'redmerle', ears: 'tipped', eyes: 'blue', neck: 'bandana', colour: 'green' },
]

const code = String(process.argv[2] ?? '').toUpperCase()
const count = Math.min(NAMES.length, Math.max(1, Number(process.argv[3]) || 3))
if (!/^[A-Z]{4}$/.test(code)) {
  console.error('Usage: npm run bots -- <room code> [how many friends]')
  process.exit(1)
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const between = (a, b) => a + Math.random() * (b - a)
const pick = (list) => list[Math.floor(Math.random() * list.length)]
const lists = new Map((await readBank()).map((p) => [p.text, [...p.answers].sort((a, b) => b.count - a.count).map((a) => a.name)]))

// popular answers for Herd (so friends often match), rarer ones for Stray
function answerFor(prompt, label) {
  const names = lists.get(prompt) ?? []
  if (label === 'herd') return pick(names.slice(0, 4))
  return pick(names.slice(Math.random() < 0.3 ? 0 : Math.min(10, names.length >> 1)))
}

async function call(id, path, body) {
  const res = await fetch(`${API}/${code}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { 'x-player-id': id, ...(body && { 'content-type': 'application/json' }) },
    body: body && JSON.stringify(body),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw Object.assign(new Error(data.error ?? `HTTP ${res.status}`), { status: res.status })
  return data
}

const bots = NAMES.slice(0, count).map((name, i) => ({ name, id: `party-bot-${i + 1}`, color: COLORS[i], dog: DOGS[i] }))
let home = false
async function goHome(why) {
  if (home) return
  home = true
  console.log(why)
  await Promise.allSettled(bots.map((b) => call(b.id, '/leave', {})))
  process.exit(0)
}
process.on('SIGINT', () => goHome('Sending the friends home.'))
process.on('SIGTERM', () => goHome('Sending the friends home.'))

const quietly = (promise) => promise.catch(() => {}) // too late, or the room moved on

async function answerSoon(bot, view, prompt, label, example) {
  const wolf = view.phase === 'survive'
  if (!wolf && Math.random() < 0.08) return // fell asleep
  await sleep(between(2000, Math.min(9000, (wolf ? view.survival : view.round).limitMs * 0.7)))
  for (let tries = 0; tries < 6; tries++) {
    const text = answerFor(prompt, label)
    if (!text) return
    if (text === example && Math.random() < 0.8) continue // (they know it's worth nothing)
    if (wolf) {
      for (let n = 2; n < text.length; n += 3) {
        await quietly(call(bot.id, '/typing', { text: text.slice(0, n) }))
        await sleep(180)
      }
    }
    const r = await quietly(call(bot.id, '/answer', { text, side: label }))
    if (!r || r.status === 'locked') return
    await sleep(600)
  }
}

// Herd, a moment for the card to turn over, then Stray
async function answerCard(bot, view) {
  const { prompt, example } = view.round
  await answerSoon(bot, view, prompt, 'herd', example)
  await sleep(2200)
  await answerSoon(bot, view, prompt, 'stray', example)
}

async function likeSomething(bot, view) {
  await sleep(between(1500, 5000))
  const side = pick(['herd', 'stray'])
  const others = view.result[side].groups.filter((g) => !g.seats.includes(view.you))
  if (others.length && Math.random() < 0.6) await quietly(call(bot.id, '/react', { side, key: pick(others).key, emoji: 'sheep' }))
}

async function sendDog(bot, view) {
  await sleep(between(800, 6000))
  if (Math.random() < 0.8) await quietly(call(bot.id, '/guard', { seat: pick(view.survival.seats) }))
}

async function play(bot, seats) {
  let view = await call(bot.id, '/join', { name: bot.name, dog: bot.dog })
  view = await call(bot.id, '')
  seats.add(view.you)
  await quietly(call(bot.id, '/color', { color: bot.color }))
  let moment = ''
  while (!home) {
    const now = [view.game, view.phase, view.round?.card].join()
    if (now !== moment) {
      moment = now
      if (view.phase === 'answer') answerCard(bot, view)
      if (view.phase === 'survive' && view.survival.picked) answerSoon(bot, view, view.survival.prompt, 'stray', view.survival.example)
      if (view.phase === 'survive' && !view.survival.picked) sendDog(bot, view)
      if (view.phase === 'reveal') likeSomething(bot, view)
      if (bot === bots[0]) console.log(view.round ? `card ${view.round.card} of ${view.round.cards}: ${view.phase}` : view.phase)
    }
    if (view.phase === 'closed') return goHome('The room closed.')
    if (seats.size === bots.length && view.players.every((p) => seats.has(p.seat))) return goHome('Everyone else left.')
    try {
      view = await call(bot.id, `?v=${view.version}`)
    } catch (err) {
      if (err.status === 404 || err.status === 403) return goHome(err.message)
      await sleep(1000) // the API is restarting
    }
  }
}

const seats = new Set()
try {
  console.log(`${bots.map((b) => b.name).join(', ')} joining ${code}. Start the game in your browser; Ctrl-C sends them home.`)
  await Promise.all(bots.map((b) => play(b, seats)))
} catch (err) {
  await goHome(err.message)
}
