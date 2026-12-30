import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { SUGGEST_VIA, distance, makeMatcher, normalize, singular } from '../src/daily/text.js'
import { judge, judgeAnswer, outcome } from '../src/daily/scoring.js'
import { cardsOf, maxTotalOf, peek } from '../src/daily/cards.js'
import { themeFor, worksBothWays } from '../src/daily/themes.js'
import { packOf } from '../src/friends/packs.js'
import { DAY_LEVELS, LEVELS, checkPrompt, pickFor, readBank, readBlocked, readRetired, spellingsOf } from '../src/daily/content.js'
import { RULED, rulesFor } from '../src/daily/kinds.js'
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

test('part of a listed answer: asked about, the most popular one', () => {
  const m = makeMatcher([
    { spelling: 'lebron james', answerId: 1, kind: 'name', count: 30 },
    { spelling: 'king james', answerId: 2, kind: 'name', count: 4 },
    { spelling: 'lemon shark', answerId: 3, kind: 'name', count: 1 },
    { spelling: 'lemon sole', answerId: 4, kind: 'name', count: 1 },
    { spelling: 'black and white', answerId: 5, kind: 'name', count: 1 },
  ])
  assert.deepEqual(m('lebron'), { result: 'match', answerId: 1, via: 'part', text: 'lebron' })
  assert.equal(m('James').answerId, 1)
  assert.ok(SUGGEST_VIA.has('part')) // never locked in without asking
  assert.equal(m('lemon').result, 'not_listed') // could be either
  assert.equal(m('white').result, 'not_listed')
})

test('points: 30, 60, 90 or 120 by where the answer ranks', () => {
  // 40 answers: 100, 99, ... 71, then ten that one person gave
  const counts = [...Array.from({ length: 30 }, (_, i) => 100 - i), ...Array(10).fill(1)]
  const at = (label, rank) => judge(label, counts[rank - 1], counts).points
  assert.deepEqual([1, 2, 3, 4, 10, 11, 40].map((r) => at('herd', r)), [120, 90, 90, 60, 60, 30, 30])
  assert.deepEqual([1, 3, 4, 6, 7, 25, 26, 40].map((r) => at('stray', r)), [30, 30, 60, 60, 90, 90, 120, 120])
  // a few ranked answers, then a long tail (which shares rank #9): the tail is
  // the rarest for Stray, and not a top 10 answer for Herd
  const short = [46, 29, 18, 12, 7, 5, 3, 2, ...Array(50).fill(1)]
  assert.equal(judge('stray', 2, short).points, 90)
  assert.equal(judge('stray', 1, short).points, 120)
  assert.equal(judge('herd', 2, short).points, 60)
  assert.equal(judge('herd', 1, short).points, 30)
  assert.equal(judge('stray', 1, [1, 1, 1]).points, 30)
  assert.equal(judge('herd', 25, [25, 25, 50]).share, 0.25)
  // a thousand more rare answers don't make the favourite less popular
  assert.equal(judge('herd', 50, [50, ...Array(1000).fill(1)]).share, 0.5)
})

test('the example given with the question is worth 0 both ways, and the rest are ranked without it', () => {
  const rows = [{ id: 1, count: 100 }, { id: 2, count: 50 }, { id: 3, count: 40 }, { id: 4, count: 30 }, { id: 5, count: 1 }]
  for (const label of ['herd', 'stray']) assert.equal(judgeAnswer(label, 1, rows, 1).points, 0)
  assert.equal(judgeAnswer('herd', 2, rows, 1).points, 120) // the #1 of what's left
  assert.equal(judgeAnswer('herd', 2, rows).points, 90) // (no example: as ever)
  assert.equal(judgeAnswer('stray', '5', rows, '1').points, 120)
  assert.equal(judgeAnswer('herd', 1, rows, 1).share, judgeAnswer('herd', 1, rows).share) // still a share of everybody
})

test('cards: two sides of the same prompt, and old one-way dailies', () => {
  const q = (position, prompt_id) => ({ position, prompt_id })
  const cards = cardsOf([q(1, 'a'), q(2, 'a'), q(3, 'b'), q(4, 'b'), q(5, 'c'), q(6, 'c')])
  assert.deepEqual(cards.get(4), { card: 2, cards: 3, sides: 2 })
  assert.deepEqual(cardsOf([q(1, 'a'), q(2, 'b')]).get(2), { card: 2, cards: 2, sides: 1 })
  assert.equal(maxTotalOf(Array(6)), 720)
  const answers = Array.from({ length: 40 }, (_, i) => ({ name: `a${i}`, count: 100 - i, source: i === 39 ? 'learned' : 'bank' }))
  const { top, rare } = peek(answers, 'x')
  assert.deepEqual(top, ['a0', 'a1', 'a2'])
  assert.equal(rare.length, 3)
  assert.ok(rare.every((n) => Number(n.slice(1)) >= 25 && n !== 'a39'))
})

test('outcomes', () => {
  assert.equal(outcome('herd', 120), 'flock')
  assert.equal(outcome('herd', 60), 'few')
  assert.equal(outcome('herd', 30), 'alone')
  assert.equal(outcome('stray', 95), 'wolf')
  assert.equal(outcome('stray', 60), 'edge')
  assert.equal(outcome('stray', 30), 'pile')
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

test('pickFor: 3 prompts asked both ways, easy to hard, from the theme, rested ones first', async () => {
  const bank = (await readBank()).filter(worksBothWays)
  const find = (id) => bank.find((b) => b.id === id)
  for (let i = 0; i < 20; i++) {
    const { prompts } = pickFor('2027-01-09', bank, new Map())
    assert.deepEqual(prompts.map((p) => p.label), ['herd', 'stray', 'herd', 'stray', 'herd', 'stray'])
    const ids = prompts.filter((p) => p.label === 'herd').map((p) => p.id)
    assert.deepEqual(prompts.filter((p) => p.label === 'stray').map((p) => p.id), ids)
    assert.equal(new Set(ids).size, 3)
    assert.equal(new Set(ids.map((id) => packOf(find(id).text))).size, 3) // no theme: three different packs
    assert.deepEqual(ids.map((id) => find(id).level), DAY_LEVELS)
  }
  // everything ran yesterday except a few of each level: those get picked
  const fresh = new Set(LEVELS.flatMap((level) => bank.filter((p) => p.level === level && packOf(p.text) === 'food').slice(0, 3).map((p) => p.id)))
  const runs = new Map(bank.filter((p) => !fresh.has(p.id)).map((p) => [p.id, ['2027-01-09']]))
  for (const p of pickFor('2027-01-10', bank, runs, ['food']).prompts) assert.ok(fresh.has(p.id), p.id)
})

test('themes: every day of the week has at least 12 weeks of questions', async () => {
  const bank = (await readBank()).filter(worksBothWays)
  for (let i = 0; i < 7; i++) {
    const day = addDays('2027-01-03', i) // a Sunday
    const { packs } = themeFor(day)
    if (i === 0) assert.equal(themeFor(day).id, 'sunday')
    if (!packs) continue
    const pool = bank.filter((p) => packs.includes(packOf(p.text)))
    assert.ok(pool.length >= 36, `${day}: ${pool.length}`)
    for (const { id } of pickFor(day, bank, new Map(), packs).prompts) assert.ok(packs.includes(packOf(bank.find((b) => b.id === id).text)))
  }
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

test('a guess spelled the way it sounds asks "Did you mean ...?"', () => {
  const names = ['Zeus', 'Hades', 'Aphrodite', 'Beethoven', 'Mykonos', 'Van Gogh', 'Dumbledore', 'Boba Fett', 'Wall-E', 'Venice', 'Rihanna', 'Squirrel', 'Boat', 'Pasta', 'Jeans']
  const match = makeMatcher(names.map((n) => ({ spelling: normalize(n), answerId: n, kind: 'name' })))
  const heard = { zues: 'Zeus', hadies: 'Hades', afrodiete: 'Aphrodite', bhetovan: 'Beethoven', mykanus: 'Mykonos', vango: 'Van Gogh', dumbeldor: 'Dumbledore', bobafet: 'Boba Fett', walle: 'Wall-E', venis: 'Venice', riana: 'Rihanna', squeral: 'Squirrel' }
  for (const [typed, name] of Object.entries(heard)) {
    const m = match(typed)
    assert.deepEqual([typed, m.answerId], [typed, name])
    assert.ok(SUGGEST_VIA.has(m.via)) // asked, never locked in
  }
  for (const other of ['bats', 'beans', 'poster', 'venus fly', 'krillion', 'gandolf', 'idk']) assert.equal(match(other).result, 'not_listed', other)
})

test('bank: retired questions are gone, and what is left is factual', async () => {
  const retired = await readRetired()
  const bank = await readBank()
  const all = new Set(JSON.parse(await readFile(new URL('../content/prompts.json', import.meta.url), 'utf8')).prompts.map((p) => p.id))
  assert.ok(retired.size > 600 && bank.length > 500)
  for (const id of retired) assert.ok(all.has(id), `retired.txt: no question "${id}"`)
  assert.ok(!bank.some((p) => retired.has(p.id)))
  // wording that asks for an opinion, or for anything at all
  const open = /\b(something you'd|something people|something with|a reason|best(?! picture)|worst|favou?rite|you think of|people (love|hate|think))\b/i
  assert.deepEqual(bank.filter((p) => open.test(p.text)).map((p) => p.text), [])
})

test('a question about a sort of thing takes the specific ones (kinds.js)', async () => {
  const bank = await readBank()
  const ask = (id) => {
    const p = bank.find((x) => x.id === id)
    return makeMatcher(spellingsOf(p).map((s) => ({ ...s, answerId: s.answer })), (p.broad ?? []).map(normalize), rulesFor(id))
  }
  const counts = (id, guess, as) => {
    const m = ask(id)(guess)
    assert.equal(m.answerId, as, `${id}: "${guess}" gave ${m.answerId ?? m.result}`)
    assert.ok(!SUGGEST_VIA.has(m.via), `${id}: "${guess}" was only suggested`)
  }
  counts('jobtitle', 'engineer', 'Engineer')
  counts('jobtitle', 'CVS store manager', 'Store manager')
  counts('jobtitle', 'manager at a car wash', 'Manager')
  counts('jobtitle', 'left-handed widget engineer', 'Engineer')
  counts('job', 'cvs store manager', 'Store manager')
  counts('job', '3rd grade math teacher', 'Teacher')
  counts('flower', 'cherry petals', 'Cherry blossom')
  counts('flower', 'Cherry Blossoms', 'Cherry blossom')
  counts('flower', 'rose petals', 'Rose')
  counts('tree', 'cherry blossom', 'Cherry tree')
  counts('tree', 'oak leaves', 'Oak')
  counts('zoo', 'baby siberian tiger', 'Tiger')
  counts('pet', 'golden retriever puppy', 'Dog')
  counts('farm', 'spotted dairy cow', 'Cow')
  // any species counts, through its group's name where it has one (53-animals.txt)
  counts('bird', 'yellow-rumped warbler', 'Warbler')
  counts('bird', 'japanese white-eye', 'White-eye')
  counts('bug', 'ladybird', 'Ladybug')
  counts('bug', 'red admiral', 'Red admiral')
  counts('zoo', 'platypus', 'Platypus')
  counts('oceananimal', 'cleaner wrasse', 'Wrasse')
  counts('animalletterc', 'cape buffalo', 'Cape buffalo')
  // real places, however they're said (54-places.txt), and foods (55-foods.txt)
  counts('germany', 'Hannover', 'Hanover')
  counts('uscity', 'Austin, Texas', 'Austin')
  counts('uscity', 'albany new york', 'Albany')
  counts('europecity', 'Paris France', 'Paris')
  counts('mexico', 'Mexico City', 'Mexico City')
  counts('river', 'River Nile', 'Nile')
  counts('lake', 'Erie', 'Lake Erie')
  counts('water', 'lake erie', 'Lake Erie')
  counts('mountain', 'Mount Washington', 'Mount Washington')
  counts('mountain', 'croagh patrick', 'Croagh Patrick')
  counts('nationalpark', 'Yellowstone National Park', 'Yellowstone')
  counts('cheese', 'gruyere cheese', 'Gruyere')
  counts('painter', 'Gustav Klimt', 'Klimt')
  counts('composer', 'Ludwig van Beethoven', 'Beethoven')
  // (that Athens is not the one in Georgia)
  assert.equal(ask('uscity')('Athens Greece').result, 'not_listed')
  assert.equal(ask('flower')('flower petals').result, 'not_listed')
  assert.equal(ask('jobtitle')('job').result, 'too_broad')
  assert.equal(ask('zoo')('toy tiger').result, 'not_listed')
  // a slip in a longer name finds that name, not the group it ends in
  assert.equal(ask('rodent')('praire dog').answerId, 'Prairie dog')
  // spelling and feature questions still ask first
  assert.ok(SUGGEST_VIA.has(ask('bstart')('polar bear').via))
})

test("the question's own word on the end of a guess adds nothing, and letters like ø are plain ones", () => {
  const m = makeMatcher(
    [
      { spelling: 'mango', answerId: 'Mango', kind: 'name' },
      { spelling: normalize('Tromsø'), answerId: 'Tromsø', kind: 'name' },
    ],
    ['milkshake', 'drink'],
  )
  assert.equal(m('Mango milkshake').answerId, 'Mango')
  assert.equal(m('mango milkshakes').answerId, 'Mango')
  assert.equal(m('milkshake drink').result === 'match', false)
  assert.equal(m('tromso').answerId, 'Tromsø')
})

test('every spelling in the bank still finds its own answer, and the rules name real questions', async () => {
  const bank = await readBank()
  for (const id of RULED) assert.ok(bank.some((p) => p.id === id), `kinds.js: no question "${id}"`)
  for (const p of bank.filter((x) => RULED.includes(x.id))) {
    const m = makeMatcher(spellingsOf(p).map((s) => ({ ...s, answerId: s.answer })), (p.broad ?? []).map(normalize), rulesFor(p.id))
    for (const s of spellingsOf(p)) assert.equal(m(s.spelling).answerId, s.answer, `${p.id}: "${s.spelling}"`)
  }
})
