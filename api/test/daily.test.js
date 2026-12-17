import { test } from 'node:test'
import assert from 'node:assert/strict'
import { normalize, singular, makeMatcher } from '../src/daily/text.js'
import { score, outcome } from '../src/daily/scoring.js'
import { checkPrompt, readBank, spellingsOf, checkDaily, listDailyFiles, lastRunFor } from '../src/daily/content.js'
import { addDays } from '../src/daily/clock.js'

test('normalize cleans capitals, spaces, punctuation and articles', () => {
  assert.equal(normalize('  Peanut   BUTTER!! '), 'peanut butter')
  assert.equal(normalize("Noah's Ark"), 'noahs ark')
  assert.equal(normalize('the Titanic.'), 'titanic')
  assert.equal(normalize('Jalapeño'), 'jalapeno')
  assert.equal(normalize('mac & cheese'), 'mac and cheese')
  assert.equal(normalize('?!'), '')
})

test('singular', () => {
  assert.equal(singular('french fries'), 'french fry')
  assert.equal(singular('peaches'), 'peach')
  assert.equal(singular('keys'), 'key')
  assert.equal(singular('glass'), 'glass')
  assert.equal(singular('bus'), 'bus')
})

test('matcher order: exact, other names, plurals, typos, then broad / not listed', () => {
  const m = makeMatcher(
    [
      { spelling: 'butter', answerId: 1, kind: 'name' },
      { spelling: 'jam', answerId: 2, kind: 'name' },
      { spelling: 'jelly', answerId: 2, kind: 'alias' },
      { spelling: 'buter', answerId: 1, kind: 'typo' },
      { spelling: 'baked beans', answerId: 3, kind: 'name' },
    ],
    ['food', 'spread'],
  )
  assert.deepEqual(m('BUTTER'), { result: 'match', answerId: 1, via: 'exact', text: 'butter' })
  assert.equal(m('Jelly').via, 'alias')
  assert.equal(m('jams').via, 'plural')
  assert.equal(m('baked bean').answerId, 3)
  assert.equal(m('buter').via, 'typo')
  assert.equal(m('Food').result, 'too_broad')
  assert.equal(m('spreads').result, 'too_broad')
  assert.equal(m('gravel').result, 'not_listed')
  assert.equal(m('  ').result, 'empty')
})

test('scoring table', () => {
  // the toast example: butter 40 of 100
  assert.deepEqual(score('herd', 40, 100), { share: 0.4, points: 100 })
  assert.equal(score('stray', 40, 100).points, 10)
  assert.equal(score('herd', 30, 100).points, 100) // exactly 30%
  assert.equal(score('herd', 29, 100).points, 60)
  assert.equal(score('herd', 10, 100).points, 60)
  assert.equal(score('herd', 3, 100).points, 30)
  assert.equal(score('herd', 2, 100).points, 10)
  assert.equal(score('stray', 2, 100).points, 100)
  assert.equal(score('stray', 5, 100).points, 60)
  assert.equal(score('stray', 20, 100).points, 30)
})

test('outcomes', () => {
  assert.equal(outcome('herd', 100), 'flock')
  assert.equal(outcome('herd', 60), 'few')
  assert.equal(outcome('herd', 30), 'few')
  assert.equal(outcome('herd', 10), 'alone')
  assert.equal(outcome('stray', 100), 'wolf')
  assert.equal(outcome('stray', 30), 'edge')
  assert.equal(outcome('stray', 10), 'pile')
  assert.equal(outcome('stray', 0, true), 'timeout')
})

test('checkPrompt catches a spelling pointing to two answers and missing counts', () => {
  const problems = checkPrompt(
    {
      id: 'x',
      text: 'Name a sport.',
      broad: ['ball'],
      answers: [
        { name: 'Soccer', count: 5, aliases: ['football'] },
        { name: 'American football', count: 0, aliases: ['Football'] },
      ],
    },
    [],
  )
  assert.ok(problems.some((p) => p.includes('"football" points to both')))
  assert.ok(problems.some((p) => p.includes('starting count')))
})

test('the real prompt bank and day files pass their checks', async () => {
  const bank = await readBank()
  for (const p of bank) assert.deepEqual(checkPrompt(p, []), [], p.id)
  const ids = new Set()
  for (const p of bank) {
    assert.ok(!ids.has(p.id), `duplicate id ${p.id}`)
    ids.add(p.id)
    assert.ok(spellingsOf(p).length >= p.answers.length)
  }
  const runs = new Map()
  for (const day of await listDailyFiles()) {
    const { daily } = await checkDaily(day, { bank })
    for (const pick of daily.prompts) runs.set(pick.id, [...(runs.get(pick.id) ?? []), day])
  }
  for (const day of await listDailyFiles()) {
    const { problems } = await checkDaily(day, { bank, lastRun: lastRunFor(day, runs) })
    assert.deepEqual(problems, [], day)
  }
})

test('addDays', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01')
  assert.equal(addDays('2026-03-08', -1), '2026-03-07')
})
