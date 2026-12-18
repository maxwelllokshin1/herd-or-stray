import { test } from 'node:test'
import assert from 'node:assert/strict'
import { SUGGEST_VIA, distance, makeMatcher, normalize, singular } from '../src/daily/text.js'
import { score, outcome } from '../src/daily/scoring.js'
import { DAY_LEVELS, LEVELS, checkPrompt, pickFor, readBank, readBlocked, spellingsOf } from '../src/daily/content.js'
import { addDays } from '../src/daily/clock.js'
import { clusterGuesses, displayName } from '../src/daily/learn.js'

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

test('scoring: 1-100 against the most popular answer', () => {
  // the toast example: butter 40 of 100 is the top answer
  assert.deepEqual(score('herd', 40, 100, 40), { share: 0.4, points: 100 })
  assert.equal(score('stray', 40, 100, 40).points, 1) // the most popular: as bad as Stray gets
  assert.equal(score('herd', 20, 100, 40).points, 50) // half as many people
  assert.equal(score('herd', 39, 100, 40).points, 98)
  assert.equal(score('stray', 1, 100, 40).points, 98)
  assert.equal(score('stray', 21, 100, 40).points, 48)
  assert.equal(score('herd', 0, 100, 40).points, 1) // nobody yet
  assert.equal(score('stray', 0, 100, 40).points, 100)
})

test('outcomes', () => {
  assert.equal(outcome('herd', 100), 'flock')
  assert.equal(outcome('herd', 60), 'few')
  assert.equal(outcome('herd', 30), 'few')
  assert.equal(outcome('herd', 10), 'alone')
  assert.equal(outcome('stray', 95), 'wolf')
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

test('the real prompt bank passes its checks', async () => {
  const bank = await readBank()
  const blocked = await readBlocked()
  const problems = bank.flatMap((p) => checkPrompt(p, blocked))
  assert.deepEqual(problems, [])
  const ids = new Set()
  for (const p of bank) {
    assert.ok(!ids.has(p.id), `duplicate id ${p.id}`)
    ids.add(p.id)
    assert.ok(spellingsOf(p).length >= p.answers.length)
  }
  assert.ok(bank.filter((p) => p.label === 'herd').length >= 2)
  assert.ok(bank.filter((p) => p.label === 'stray').length >= 2)
})

test('pickFor: 5 prompts, 2-3 herd, easy to hard, prefers prompts that ran longest ago', async () => {
  const bank = await readBank()
  const rank = (id) => LEVELS.indexOf(bank.find((b) => b.id === id).level)
  for (let i = 0; i < 20; i++) {
    const { prompts } = pickFor('2027-01-10', bank, new Map())
    assert.equal(prompts.length, 5)
    assert.equal(new Set(prompts.map((p) => p.id)).size, 5)
    const herd = prompts.filter((p) => p.label === 'herd').length
    assert.ok(herd === 2 || herd === 3)
    for (const p of prompts) assert.equal(bank.find((b) => b.id === p.id).label, p.label)
    assert.deepEqual(prompts.map((p) => LEVELS[rank(p.id)]), DAY_LEVELS)
  }
  // everything ran yesterday except one prompt of each label and level: those get picked
  const fresh = new Set()
  for (const label of ['herd', 'stray'])
    for (const level of LEVELS) bank.filter((p) => p.label === label && p.level === level).slice(0, 3).forEach((p) => fresh.add(p.id))
  const runs = new Map(bank.filter((p) => !fresh.has(p.id)).map((p) => [p.id, ['2027-01-09']]))
  const { prompts } = pickFor('2027-01-10', bank, runs)
  for (const p of prompts) assert.ok(fresh.has(p.id), p.id)
})

test('a kind of a listed answer counts as that answer', () => {
  const m = makeMatcher([
    { spelling: 'butterfly', answerId: 1, kind: 'name' },
    { spelling: 'dog', answerId: 2, kind: 'name' },
    { spelling: 'retriever', answerId: 2, kind: 'alias' },
    { spelling: 'ice cream', answerId: 3, kind: 'name' },
    { spelling: 'cream', answerId: 4, kind: 'name' },
  ])
  assert.deepEqual([m('Monarch Butterflies').answerId, m('Monarch Butterflies').via], [1, 'general'])
  assert.equal(m('golden retriever').answerId, 2)
  // the player is asked first: "russian beet" -> Did you mean Beet?
  assert.ok(SUGGEST_VIA.has(m('monarch butterfly').via))
  assert.equal(m('chocolate ice cream').answerId, 3) // the longest listed ending wins
  assert.equal(m('hot dog').result, 'not_listed') // not a kind of dog
  assert.equal(m('stuffed dog').result, 'not_listed') // not a real one
  assert.deepEqual([m('monarch buterfly').answerId, m('monarch buterfly').via], [1, 'fuzzy'])
})

test('addDays', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01')
  assert.equal(addDays('2026-03-08', -1), '2026-03-07')
})

test('near-misses: long words forgive a slip, short words and ties do not', () => {
  assert.equal(distance('spagetti', 'spaghetti'), 1)
  assert.equal(distance('brocolli', 'broccoli'), 2)
  assert.equal(distance('teh', 'the'), 1) // swapped letters count once
  const m = makeMatcher([
    { spelling: 'spaghetti', answerId: 1, kind: 'name' },
    { spelling: 'jeans', answerId: 2, kind: 'name' },
    { spelling: 'pancake', answerId: 3, kind: 'name' },
    { spelling: 'pancade', answerId: 4, kind: 'name' },
    { spelling: 'strawberries', answerId: 5, kind: 'name' },
  ])
  assert.deepEqual([m('spagetti').result, m('spagetti').answerId, m('spagetti').via], ['match', 1, 'fuzzy'])
  assert.equal(m('beans').result, 'not_listed') // too short to guess at
  assert.equal(m('pancaxe').result, 'not_listed') // as close to two answers
  assert.equal(m('strawbrries').answerId, 5)
  assert.equal(m('xpaghetti').result, 'not_listed') // first letter must match
})

test('spellings saved as "ai" (from the old AI referee) still ask "Did you mean"', () => {
  const m = makeMatcher([
    { spelling: 'jam', answerId: 1, kind: 'name' },
    { spelling: 'strawberry jam', answerId: 1, kind: 'ai' },
  ])
  assert.equal(m('jam').via, 'exact')
  assert.deepEqual([m('Strawberry jam').answerId, m('Strawberry jam').via], [1, 'ai'])
})

// ---- learning new answers from tries ----------------------------------------

test('learn: misspellings join the most-tried spelling', () => {
  const g = (raw, player) => ({ key: singular(normalize(raw)), raw, player })
  const clusters = clusterGuesses([
    g('Penguin', 'a'), g('penguins', 'b'), g('pengiun', 'c'), g('Penguin', 'd'),
    g('owl', 'a'), g('owl', 'a'), // one player twice is still one player
    g('emu', 'e'),
  ])
  const penguin = clusters.find((c) => c.key === 'penguin')
  assert.equal(penguin.players.size, 4)
  assert.deepEqual([...penguin.keys.keys()].sort(), ['pengiun', 'penguin'])
  assert.equal(displayName(penguin), 'Penguin')
  assert.equal(clusters.find((c) => c.key === 'owl').players.size, 1)
  // short words are never merged ("owl" and "own" are different things)
  assert.equal(clusterGuesses([g('owl', 'a'), g('own', 'b')]).length, 2)
})

test('learn: display names keep how people typed them, minus shouting', () => {
  assert.equal(displayName({ key: 'peanut butter', raws: new Map([['PEANUT BUTTER', 3], ['peanut  butter', 1]]) }), 'Peanut butter')
  assert.equal(displayName({ key: 'watch tv', raws: new Map([['watch TV', 2]]) }), 'Watch TV')
})

test('learn: learned spellings match, learned typos are suggested', () => {
  const match = makeMatcher([
    { spelling: 'penguin', answerId: 9, kind: 'learned' },
    { spelling: 'pengiun', answerId: 9, kind: 'learned_typo' },
  ])
  assert.equal(match('Penguins').via, 'plural')
  assert.equal(match('penguin').via, 'alias')
  assert.ok(SUGGEST_VIA.has(match('pengiun').via))
})
