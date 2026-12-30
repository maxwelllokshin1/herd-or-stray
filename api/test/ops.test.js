import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { readBank } from '../src/daily/content.js'
import { checkQuery, fameNeeded } from '../src/daily/lookup.js'
import { pileOf, rateOf } from '../src/ops/rejects.js'
import { LEARN, needed, readLearnBlocked, unlearnCommand, usable } from '../src/daily/learn.js'
import { blame, formatAlert, splitMessage } from '../src/ops/discord.js'
import { formatReport } from '../src/ops/report.js'
import { formatBankLoaded, formatDayClosed, formatLearned } from '../src/ops/updates.js'

// ---- learning: who counts, how many must agree, what's never learned --------

test('learn: busy questions need more players to agree', () => {
  assert.equal(needed(0), LEARN.minPlayers)
  assert.equal(needed(100), LEARN.minPlayers)
  assert.equal(needed(1000), 20)
})

test('learn: rude guesses are never learned, normal words that contain them are', async () => {
  const blocked = await readLearnBlocked()
  for (const bad of ['fuckface', 'mother fucker', 'kiss my ass', 'bull shit', 'stupid']) assert.equal(usable(bad, blocked), false, bad)
  for (const ok of ['class', 'assassin', 'bass guitar', 'mother figure', 'shiitake', 'cocktail', 'scuttle']) assert.equal(usable(ok, blocked), true, ok)
})

test('learn: the unlearn command is safe to paste', () => {
  assert.equal(unlearnCommand('fruit', 'Kiwi"; rm -rf ~ `x`'), './deploy/unlearn.sh fruit "kiwi rm rf x"')
})

// ---- Discord -----------------------------------------------------------------

test('discord: long messages split on lines, under the limit', () => {
  const parts = splitMessage(['a'.repeat(15), 'b'.repeat(15), 'c'.repeat(45)].join('\n'), 20)
  assert.deepEqual(parts, ['a'.repeat(15), 'b'.repeat(15), 'c'.repeat(20), 'c'.repeat(20), 'c'.repeat(5)])
})

test('discord: an update in the last day gets the blame', () => {
  const rel = { commit: 'abc123', subject: 'new scoring', author: 'Max', at: '2026-12-19T10:00:00Z' }
  assert.match(blame('the database', Date.parse('2026-12-19T13:00:00Z'), rel), /^Probably the last update \(abc123 "new scoring" by Max, 3 hours ago\), otherwise the database$/)
  assert.equal(blame('the database', Date.parse('2026-12-21T13:00:00Z'), rel), 'the database')
  assert.equal(blame('', Date.parse('2026-12-21T13:00:00Z'), null), '')
})

test('discord: the system alert has every part', () => {
  const text = formatAlert({ what: 'W', where: 'H', todo: 'T', look: 'L', blame: 'B' })
  assert.match(text, /^🔴 🔴 🔴 🔴 🔴 {2}SYSTEM ALERT 🔴 🔴 🔴 🔴 🔴\n/)
  for (const part of ['What happened:** W', 'Where it happened:** H', 'What to do about it:** T', 'Where to look:** L', 'Who to blame:** B']) {
    assert.ok(text.includes(part), part)
  }
  assert.ok(!formatAlert({ what: 'W', where: 'H', todo: 'T', look: 'L', blame: '' }).includes('Who to blame'))
})

// ---- the daily report -------------------------------------------------------------

const base = {
  today: '2026-12-19',
  gameUp: true,
  site: 'https://example.com',
  todayStatus: 'live',
  planned: 7,
  planAhead: 7,
  repeats: [],
  stats: { players: 212, answers: 980, rounds: 64 },
  learned: [{ prompt_id: 'fruit', text: 'Name a fruit.', name: 'Kiwi', players: 5 }],
  unused: 1102,
  server: { backupAt: Date.parse('2026-12-19T09:15:00Z'), backupSize: '3.1MB', disk: 41, memFree: 63, known: true },
  errors: [],
  now: Date.parse('2026-12-19T14:00:00Z'),
}

test('report: a good day', () => {
  assert.equal(
    formatReport(base),
    [
      '✅ **Herd or Stray: Dec 19** ✅',
      '- No repeating questions',
      '- 212 played yesterday',
      '- 980 daily answers',
      '- 64 unlimited rounds',
      '',
      '🧠 Learned 1 answer:',
      '1. Question: Name a fruit. | Answer: Kiwi | 5 players | unlearn = `./deploy/unlearn.sh fruit "kiwi"`',
      '',
      '💾 Backup 4:15am, 3.1MB · disk 41% used · memory OK',
      '',
      '✅ Questions never used: 1,102 (~367 days left)',
    ].join('\n'),
  )
})

test('report: problems show up', () => {
  const text = formatReport({
    ...base,
    gameUp: false,
    todayStatus: 'scheduled',
    planned: 5,
    repeats: [{ day: '2026-12-23', text: 'Name a *bird*.', last: '2026-03-02' }],
    learned: [],
    unused: 24,
    server: { ...base.server, backupAt: Date.parse('2026-12-17T09:15:00Z'), disk: 93, memFree: 4 },
    errors: [{ kind: 'Request failed', place: 'POST /api/daily/answer', hint: 'docker compose logs api', times: 12 }],
  })
  assert.match(text, /^🔴 \*\*Herd or Stray: Dec 19\*\* 🔴\n- 🔴 The game isn't reachable/)
  assert.match(text, /Today's daily isn't live \(scheduled\)/)
  assert.match(text, /Only 5 of the next 7 days are planned/)
  assert.match(text, /⚠️ REPEATING QUESTION INCOMING \| Dec 23 \| Name a \\\*bird\\\*\. \(last ran Mar 2\)/)
  assert.match(text, /🧠 No new answers learned/)
  assert.match(text, /💾 🔴 last backup Dec 17 4:15am, 3\.1MB · 🔴 disk 93% used · ⚠️ memory low \(4% free\)/)
  assert.match(text, /🔴 Questions never used: 24 \(~8 days left\)/)
  assert.match(text, /⚠️ Errors in the last 24h: 12\n- Request failed ×12 \| POST \/api\/daily\/answer \| `docker compose logs api`$/)
})

test('report: says when the next report comes', () => {
  const next = Date.parse('2026-12-20T14:00:00Z')
  assert.match(formatReport({ ...base, nextReportAt: next }), /\n\n🕘 Next report: Dec 20, 9:00am EST \(in 24h 0m\)$/)
  assert.match(formatReport({ ...base, nextReportAt: base.now + 45 * 60_000 }), /\(in 45m\)$/)
  assert.ok(!formatReport(base).includes('Next report')) // no cron line: no guess
})

test('report: no errors means no errors section', () => {
  assert.ok(!formatReport(base).includes('Errors'))
  assert.match(formatReport({ ...base, unused: 120 }), /⚠️ Questions never used: 120 \(~40 days left\)/)
})

// ---- 📊 🧠 📚 data updated -------------------------------------------------------

test('updates: a closed day', () => {
  const text = formatDayClosed({
    day: '2026-12-18',
    players: 212,
    unlimited: { rounds: 64, answers: 310 },
    questions: [
      { position: 1, label: 'herd', text: 'Name a fruit.', answers: 200, top: 'Apple', topTimes: 45 },
      { position: 2, label: 'stray', text: 'Name a *bird*.', answers: 0, top: null, topTimes: 0 },
    ],
  })
  assert.equal(
    text,
    [
      "📊 **Data updated: Dec 18's daily is in**",
      '- 212 players · 200 answers added to the popularity counts',
      '- Unlimited that day: 64 rounds · 310 answers counted',
      '1. 🐑 Name a fruit. | top: Apple (45 of 200)',
      '2. 🐺 Name a \\*bird\\*. | no answers',
    ].join('\n'),
  )
  assert.match(formatDayClosed({ day: '2026-12-18', players: 0, unlimited: { rounds: 1, answers: 5 }, questions: [] }), /Nobody played the daily[\s\S]*1 round · 5 answers counted$/)
})

test('updates: learned answers and bank loads', () => {
  assert.equal(
    formatLearned([{ prompt_id: 'fruit', text: 'Name a fruit.', name: 'Kiwi', players: 5 }]),
    '🧠 **Data updated: learned 1 new answer**\n1. Question: Name a fruit. | Answer: Kiwi | 5 players | unlearn = `./deploy/unlearn.sh fruit "kiwi"`',
  )
  assert.equal(
    formatBankLoaded({ questions: 1177, answers: 25771 }, { questions: 1180, answers: 25840 }),
    '📚 **Data updated: question bank loaded**\n- 1,180 questions (+3) · 25,840 answers (+69)',
  )
})

// ---- the live check, and sorting refused guesses ------------------------------

test('live check: the query starts from the guess and keeps every rule', () => {
  const film = checkQuery({ by: 'P31', of: ['Q11424'], before: { P577: 1980 }, min: 28 }, ['Q1', 'Q2'])
  assert.match(film, /VALUES \?i \{ wd:Q1 wd:Q2 \}/)
  assert.match(film, /\(wdt:P31\)\/wdt:P279\* \?x \. VALUES \?x \{ wd:Q11424 \}/)
  assert.match(film, /YEAR\(\?date\) < 1980/)
  const town = checkQuery({ by: 'P31', of: ['Q515'], with: { P17: ['Q29'] }, need: ['P18'], min: 30 }, ['Q3'])
  assert.match(town, /wdt:P17 \?w0 \. VALUES \?w0 \{ wd:Q29 \}/)
  assert.match(town, /FILTER EXISTS \{ \?i wdt:P18 \[\] \}/)
  assert.match(checkQuery({ by: 'P171', of: ['Q7377'], min: 40 }, ['Q4']), /wdt:P171\* \?x/)
  assert.equal(fameNeeded({ min: 4 }), 3)
  assert.equal(fameNeeded({ min: 40 }), 10)
})

test('live check: every rule is for a question in the bank, and well formed', async () => {
  const ids = new Set((await readBank()).map((p) => p.id))
  const { questions } = JSON.parse(await readFile(new URL('../content/wikidata.json', import.meta.url), 'utf8'))
  for (const [id, s] of Object.entries(questions)) {
    assert.ok(ids.has(id), `${id} isn't a question`)
    assert.match(s.by, /^P\d+(\|P\d+)*$/, id)
    assert.ok(s.min >= 1 && s.of.length && s.of.every((q) => /^Q\d+$/.test(q)), id)
  }
})

test('refused guesses: which pile, and the share of good ones refused', () => {
  assert.equal(pileOf({ result: 'too_broad' }), 'too broad')
  assert.match(pileOf({ result: 'match', via: 'fuzzy' }), /^spelling/)
  assert.equal(pileOf({ result: 'match', via: 'alias' }), 'counts now')
  assert.match(pileOf({ result: 'match', via: 'exact' }, 'new'), /missing/)
  assert.match(pileOf({ result: 'not_listed' }, 'invalid', true), /wrong/)
  assert.equal(pileOf({ result: 'not_listed' }, undefined, false), 'for you to decide')
  assert.equal(rateOf(0, 0), 0)
  assert.equal(rateOf(1, 3), 0.25)
})
