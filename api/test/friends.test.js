import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cleanDog } from '../src/friends/dog.js'
import { scoreRound, awardsFor } from '../src/friends/scoring.js'
import { packOf, PACK_IDS } from '../src/friends/packs.js'
import { CODE_RE, MAX_PLAYERS, TIMES, cleanNickname, createBarns } from '../src/friends/barn.js'

// ---- scoring ----

test("herd: the daily's points, and one step up if a friend said it too", () => {
  const answers = { a: { answerId: 2, name: 'Jam' }, b: { answerId: 2, name: 'Jam' }, c: { answerId: 1, name: 'Butter' }, d: { answerId: 5, name: 'Ghee' }, e: null }
  const { groups, points } = scoreRound({ label: 'herd', answers, world: { 1: 100, 2: 50, 3: 40, 4: 30, 5: 1 } })
  assert.deepEqual(groups.map((g) => [g.name, g.seats.length, g.wolf, g.points]), [['Jam', 2, false, 120], ['Butter', 1, true, 120], ['Ghee', 1, true, 30]])
  assert.deepEqual(points.a, { base: 120, total: 120, matches: 1 }) // #2 worldwide is 90, +30 with a friend
  assert.deepEqual(points.c, { base: 120, total: 120, matches: 0 }) // the #1 answer: already the most
  assert.equal(points.e, undefined) // asleep: scores nothing
})

test('stray: rare answers score most, but a clash with a friend is only worth 30', () => {
  const world = { 1: 100, 2: 50, 3: 40, 4: 30, 5: 1 }
  const alone = scoreRound({ label: 'stray', answers: { a: { answerId: 5, name: 'Ghee' }, b: { answerId: 1, name: 'Butter' } }, world })
  assert.equal(alone.points.a.base, 120)
  assert.equal(alone.points.b.base, 30)
  assert.equal(alone.groups[0].clash, false)
  const both = scoreRound({ label: 'stray', answers: { a: { answerId: 5, name: 'Ghee' }, b: { answerId: 5, name: 'Ghee' } }, world })
  assert.equal(both.groups[0].clash, true)
  assert.equal(both.points.a.base, 30)
})

test('the golden card doubles what is added, and points are always whole steps', () => {
  const { points } = scoreRound({ label: 'herd', answers: { a: { answerId: 1, name: 'X' } }, world: { 1: 9 }, times: 2 })
  assert.deepEqual(points.a, { base: 120, total: 240, matches: 0 })
  // no worldwide counts to go by: the room alone decides
  const blind = scoreRound({ label: 'herd', answers: { a: { answerId: 1, name: 'X' }, b: { answerId: 1, name: 'X' }, c: { answerId: 2, name: 'Y' } }, world: {} })
  assert.deepEqual([blind.points.a.base, blind.points.c.base], [90, 60])
})

test('the example is free: worth nothing on either side, no clash, no match, and it moves nobody else down', () => {
  const world = { 1: 100, 2: 50, 3: 40, 4: 30, 5: 1 }
  const answers = { a: { answerId: 1, name: 'Butter' }, b: { answerId: 1, name: 'Butter' }, c: { answerId: 2, name: 'Jam' } }
  for (const label of ['herd', 'stray']) {
    const { groups, points } = scoreRound({ label, answers, world, example: 1, times: 2 })
    const free = groups.find((g) => g.name === 'Butter')
    assert.deepEqual([free.free, free.points, free.clash, free.wolf], [true, 0, false, false])
    assert.deepEqual([points.a.total, points.b.total, points.a.matches], [0, 0, 0])
    assert.equal(points.c.base, label === 'herd' ? 120 : 30) // Jam is the #1 answer now
  }
})

test('awards: Chief Shepherd, Lone Wolf of the Night, Wool Twins, Flip of the Night', () => {
  const r1 = { card: 1, ...scoreRound({ label: 'herd', answers: { a: { answerId: 1, name: 'X' }, b: { answerId: 1, name: 'X' }, c: { answerId: 2, name: 'Y' } }, world: {} }) }
  const r2 = { card: 1, ...scoreRound({ label: 'stray', answers: { a: { answerId: 1, name: 'X' }, b: { answerId: 1, name: 'X' }, c: { answerId: 3, name: 'Z' } }, world: {} }) }
  const awards = awardsFor([r1, r2], { a: 100, b: 90, c: 150 })
  const by = Object.fromEntries(awards.map((x) => [x.id, x]))
  assert.deepEqual(by.shepherd.seats, ['a']) // a and b tie on matches; a scored more
  assert.deepEqual(by.wolf.seats, ['c'])
  assert.equal(by.wolf.count, 2)
  assert.deepEqual(by.twins.seats.sort(), ['a', 'b'])
  assert.deepEqual([by.flip.seats, by.flip.count], [['c'], 180]) // 60 + 120
  assert.equal(awardsFor([], {}).length, 0)
})

// ---- packs and codes ----

test('packs sort prompts by their words', () => {
  assert.equal(packOf('Name a word that rhymes with "cake."'), 'words')
  assert.equal(packOf('Name a country in Europe.'), 'places')
  assert.equal(packOf('Name a pizza topping.'), 'food')
  assert.equal(packOf('Name a nocturnal animal.'), 'animals')
  assert.equal(packOf('Name a famous movie villain.'), 'fame')
  assert.equal(packOf('Name something you lock.'), 'everyday')
  assert.equal(PACK_IDS.at(-1), 'everyday')
})

test('nicknames keep letters, spaces and a little punctuation', () => {
  assert.equal(cleanNickname('  Zoë  <script>  '), 'Zoë script')
  assert.equal(cleanNickname("O'Brien-Smith the third"), "O'Brien-Smith th")
})

// ---- a whole game, with a fake clock ----

function setup({ prompts: extra = [], random } = {}) {
  let t = 1_000_000
  const clock = { now: () => t, go: (ms) => (t += ms) }
  const prompts = [
    { promptId: 'toast', text: 'Name something you put on toast.', example: { answerId: 4, name: 'Apple' } },
    { promptId: 'fruit', text: 'Name a fruit.' },
    ...extra,
  ]
  const tallies = []
  const ANSWERS = { butter: [1, 'Butter'], jam: [2, 'Jam'], kiwi: [3, 'Kiwi'], apple: [4, 'Apple'] }
  const barns = createBarns({
    now: clock.now,
    pickQuestions: async ({ count, label, used = [] }) => prompts.filter((p) => !!p.wolf === (label === 'stray') && !used.includes(p.promptId)).slice(0, count),
    judge: async (_id, text) => {
      const hit = ANSWERS[text.trim().toLowerCase()]
      if (text === 'jamm') return { status: 'suggest', suggestion: 'Jam' }
      return hit ? { status: 'match', answerId: hit[0], name: hit[1] } : { status: 'retry', reason: 'not_listed' }
    },
    worldCounts: async () => ({ 1: 100, 2: 50, 3: 2, 4: 80, 8: 10, 9: 5 }),
    answerName: async (id) => Object.values(ANSWERS).find(([n]) => String(n) === String(id))?.[1] ?? null,
    tally: async (list) => void tallies.push(...list),
    random,
    blocked: ['bad'],
    rudeNames: { whole: ['bad'], anywhere: ['worse'] },
  })
  // keep every phone "connected" as time passes
  const run = async (ms, ids = ['host-0001', 'friend-001', 'friend-002']) => {
    for (let left = ms; left > 0; left -= 250) {
      clock.go(Math.min(250, left))
      for (const id of ids) {
        try {
          barns.wait({ code, playerId: id, since: null })
        } catch {
          /* not in the barn */
        }
      }
      await barns.tick()
    }
  }
  let code
  return { barns, clock, run, tallies, setCode: (c) => (code = c) }
}

test('a barn: create, join, options, play two cards both ways, awards, play again', async () => {
  const { barns, run, setCode, tallies } = setup()
  const host = 'host-0001'
  const v0 = barns.create({ playerId: host, name: 'Max' })
  setCode(v0.code)
  assert.match(v0.code, CODE_RE)
  assert.ok(!/[OIL]/.test(v0.code))
  assert.equal(v0.you, v0.host)
  assert.equal(v0.phase, 'lobby')

  const vA = barns.join({ code: v0.code.toLowerCase(), playerId: 'friend-001', name: 'Ana' })
  assert.notEqual(vA.you, vA.host)
  assert.notEqual(vA.players[1].color, vA.players[0].color) // each gets a free colour
  // other players never see anyone's player id
  assert.ok(!JSON.stringify(vA).includes('host-0001'))

  await assert.rejects(() => barns.start({ code: v0.code, playerId: 'friend-001' }), /Only the host/)
  assert.throws(() => barns.join({ code: v0.code, playerId: 'friend-002', name: 'ana' }), /already called/)
  barns.join({ code: v0.code, playerId: 'friend-002', name: 'Bo' })
  assert.throws(() => barns.color({ code: v0.code, playerId: 'friend-002', color: vA.players[0].color }), /already has/)
  barns.color({ code: v0.code, playerId: 'friend-002', color: 'berry' })
  assert.throws(() => barns.options({ code: v0.code, playerId: host, cards: 7 }), /3, 4 or 6/)
  assert.throws(() => barns.options({ code: v0.code, playerId: host, wolfChance: 25 }), /wolf chances/)
  assert.equal(barns.options({ code: v0.code, playerId: host, wolfChance: 4 }).options.wolfChance, 4)
  barns.options({ code: v0.code, playerId: host, cards: 3, timeSeconds: 10, packs: ['food', 'everyday'] })

  let v = await barns.start({ code: v0.code, playerId: host })
  assert.equal(v.phase, 'slam')
  assert.deepEqual([v.round.card, v.round.cards, v.round.golden], [1, 2, false]) // only 2 prompts to pick from
  assert.deepEqual([v.round.prompt, v.round.example], [null, null]) // the card is dealt first
  await run(TIMES.slam(1))
  const see = (id = host) => barns.wait({ code: v0.code, playerId: id }).now
  const say = (id, side, text) => barns.answer({ code: v0.code, playerId: id, side, text })
  v = see()
  assert.equal(v.phase, 'answer')
  assert.equal(v.round.limitMs, 11_000) // 10s + the 1s grayed-out start
  assert.deepEqual([v.round.prompt, v.round.example, v.round.side], ['Name something you put on toast.', 'Apple', 'herd'])
  const start = v.round.leftMs.herd

  assert.deepEqual(await say(host, 'herd', 'nope'), { status: 'retry', reason: 'not_listed' })
  assert.equal((await say('friend-001', 'herd', 'jamm')).status, 'suggest')
  await assert.rejects(say(host, 'stray', 'kiwi'), /Herd side comes first/)
  assert.equal((await say(host, 'herd', 'Butter')).status, 'locked')
  // your own card turns over, with the same time again; nobody else's does
  v = see()
  assert.deepEqual([v.phase, v.round.side, v.round.yours], ['answer', 'stray', { herd: 'Butter', stray: null }])
  assert.equal(v.round.leftMs.stray, 11_000 + TIMES.flip)
  assert.deepEqual([see('friend-001').round.side, see('friend-001').round.leftMs.herd], ['herd', start])
  assert.ok(v.players.every((p) => !p.answered))
  await say(host, 'stray', 'kiwi')
  assert.deepEqual(see().players.map((p) => p.answered), [true, false, false])
  await say('friend-001', 'herd', 'butter')
  await say('friend-001', 'stray', 'apple') // the example
  await say('friend-002', 'herd', 'jam')
  assert.equal(see().phase, 'answer') // still waiting for one Stray side...
  await run(TIMES.flip + 11_000 + TIMES.grace + TIMES.allIn + 500) // ...which runs out of time
  v = see()
  assert.equal(v.phase, 'reveal')

  // both sides at once, and the scores
  const me = v.you
  const { herd, stray } = v.result
  assert.deepEqual(herd.groups.map((g) => [g.name, g.seats.length, g.wolf]), [['Butter', 2, false], ['Jam', 1, true]])
  assert.deepEqual([herd.points[me].total, stray.points[me].total], [120, 120])
  assert.equal(stray.points[see('friend-001').you].total, 0) // the example gives nothing
  assert.deepEqual([herd.asleep.length, stray.asleep.length], [0, 1])
  assert.equal(v.players.find((p) => p.seat === me).score, 240)
  // the world's answers: its favourite and its most unique, never the example
  assert.equal(herd.world.top.name, 'Butter')
  assert.equal(herd.world.top.share, 100 / 247)
  assert.equal(herd.world.rarest.name, 'Kiwi')

  // likes: a sheep, for an answer on one of the sides
  const like = (id, emoji = 'sheep', side = 'herd') => barns.react({ code: v0.code, playerId: id, side, key: '2', emoji })
  assert.throws(() => like(host, 'wolf'), /sheep/)
  assert.throws(() => like(host, 'sheep', 'stray'), /No such answer/)
  like('friend-001')
  v = like(host)
  assert.deepEqual(v.result.herd.reactions['2'], { sheep: 2, mine: ['sheep'] })
  assert.equal(like(host).result.herd.reactions['2'].sheep, 1) // tap again: taken back
  // Herd answers and likes went to the worldwide counts (Stray ones would blur what most people say)
  const answered = tallies.filter((t) => t.kind === 'answer')
  assert.deepEqual(answered.map((t) => [t.playerId, t.promptId, t.answerId]).sort(), [['friend-001', 'toast', 1], ['friend-002', 'toast', 2], ['host-0001', 'toast', 1]])
  assert.deepEqual(tallies.filter((t) => t.kind === 'like').map((t) => [t.playerId, t.answerId]), [['friend-001', 2], ['host-0001', 2]])

  // the last card is golden (the wolf has no question here, so it stays away)
  v = await barns.next({ code: v0.code, playerId: host })
  assert.deepEqual([v.phase, v.round.card, v.round.golden, v.round.prompt], ['slam', 2, true, null])
  await run(TIMES.slam(2))
  for (const id of [host, 'friend-001', 'friend-002']) {
    await say(id, 'herd', 'jam')
    await say(id, 'stray', 'kiwi')
  }
  await run(TIMES.allIn + 250) // everyone's in: the scores come early
  v = see()
  assert.equal(v.phase, 'reveal')
  assert.deepEqual(v.result.herd.points[me], { base: 120, total: 240, matches: 2 }) // 90, +30 together, doubled
  assert.equal(v.result.stray.groups[0].clash, true)
  assert.equal(v.result.stray.points[me].total, 60) // a clash: 30, doubled
  await run(TIMES.reveal(3) + 500)
  v = see()
  assert.equal(v.phase, 'end')
  assert.ok(v.awards.some((a) => a.id === 'twins'))
  // what everyone said, side by side
  assert.equal(v.history.length, 4)
  assert.deepEqual([v.history[0].prompt, v.history[0].card, v.history[1].card], ['Name something you put on toast.', 1, 1])
  assert.equal(v.history[0].answers[me], 'Butter')
  assert.equal(v.history[1].answers[me], 'Kiwi')
  assert.equal(v.players.find((p) => p.seat === me).score, 240 + 240 + 60)

  v = barns.again({ code: v0.code, playerId: host })
  assert.equal(v.phase, 'lobby')
  assert.equal(v.game, 2)
  assert.ok(v.players.every((p) => p.score === 0))
  assert.equal(v.players.length, 3)
})

test('running out of time on Herd turns the card over by itself, with the full time for Stray', async () => {
  const { barns, run, setCode } = setup()
  const { code } = barns.create({ playerId: 'host-0001', name: 'Max' })
  setCode(code)
  barns.join({ code, playerId: 'friend-001', name: 'Ana' })
  barns.options({ code, playerId: 'host-0001', timeSeconds: 10 })
  await barns.start({ code, playerId: 'host-0001' })
  await run(TIMES.slam(1))
  await run(11_000 + TIMES.flipLate)
  const v = barns.wait({ code, playerId: 'host-0001' }).now
  assert.deepEqual([v.phase, v.round.side], ['answer', 'stray'])
  assert.ok(Math.abs(v.round.leftMs.stray - 11_000) <= 250)
  assert.deepEqual(await barns.answer({ code, playerId: 'host-0001', side: 'herd', text: 'jam' }), { status: 'locked', timedOut: true })
  assert.equal((await barns.answer({ code, playerId: 'host-0001', side: 'stray', text: 'jam' })).answer, 'Jam')
  await run(11_000 + TIMES.grace + TIMES.allIn + 500) // nobody else answers: it still ends
  assert.equal(barns.wait({ code, playerId: 'host-0001' }).now.phase, 'reveal')
})

test('the host leaving hands the barn to the next player; a refresh keeps your seat', async () => {
  const { barns, run, setCode } = setup()
  const v0 = barns.create({ playerId: 'host-0001', name: 'Max' })
  setCode(v0.code)
  const a = barns.join({ code: v0.code, playerId: 'friend-001', name: 'Ana' })
  barns.join({ code: v0.code, playerId: 'friend-002', name: 'Bo' })

  // rejoining (e.g. after a refresh, or a second "join") is the same seat
  const again = barns.join({ code: v0.code, playerId: 'friend-001', name: 'Ana' })
  assert.equal(again.you, a.you)
  assert.equal(again.players.length, 3)

  barns.leave({ code: v0.code, playerId: 'host-0001' })
  let v = barns.wait({ code: v0.code, playerId: 'friend-001' }).now
  assert.equal(v.host, a.you)
  assert.equal(v.players.length, 2)

  // the new host's phone goes quiet: the next one takes over
  await run(TIMES.away + 1000, ['friend-002'])
  v = barns.wait({ code: v0.code, playerId: 'friend-002' }).now
  assert.equal(v.host, v.you)
  assert.ok(v.players.find((p) => p.seat === a.you).away)
})

test('a barn holds 12 at most, and an unknown code is a 404', () => {
  const { barns } = setup()
  const v = barns.create({ playerId: 'host-0001', name: 'Host' })
  for (let i = 1; i < MAX_PLAYERS; i++) barns.join({ code: v.code, playerId: `player-${String(i).padStart(4, '0')}`, name: `P${'abcdefghijklmnop'[i]}` })
  assert.throws(() => barns.join({ code: v.code, playerId: 'player-late', name: 'Late' }), /full/)
  assert.throws(() => barns.join({ code: 'ZZZZ', playerId: 'player-late', name: 'Late' }), (err) => err.status === 404)
})

test('waiting phones hear about a change straight away', async () => {
  const { barns } = setup()
  const v = barns.create({ playerId: 'host-0001', name: 'Host' })
  const w = barns.wait({ code: v.code, playerId: 'host-0001', since: v.version })
  assert.ok(w.promise)
  barns.join({ code: v.code, playerId: 'friend-001', name: 'Ana' })
  const seen = await w.promise
  assert.equal(seen.players.length, 2)
})

test('a game that drops to one sheep ends the room; the lobby lets you wait alone', async () => {
  const { barns, run, setCode } = setup()
  const v0 = barns.create({ playerId: 'host-0001', name: 'Max' })
  setCode(v0.code)
  barns.join({ code: v0.code, playerId: 'friend-001', name: 'Ana' })

  // the lobby: someone leaving just frees their seat
  barns.leave({ code: v0.code, playerId: 'friend-001' })
  assert.equal(barns.wait({ code: v0.code, playerId: 'host-0001' }).now.phase, 'lobby')
  barns.join({ code: v0.code, playerId: 'friend-001', name: 'Ana' })

  // no packs: can't start
  barns.options({ code: v0.code, playerId: 'host-0001', packs: [] })
  await assert.rejects(barns.start({ code: v0.code, playerId: 'host-0001' }), /pack/)
  barns.options({ code: v0.code, playerId: 'host-0001', packs: PACK_IDS })

  await barns.start({ code: v0.code, playerId: 'host-0001' })
  barns.leave({ code: v0.code, playerId: 'friend-001' })
  const v = barns.wait({ code: v0.code, playerId: 'host-0001' }).now
  assert.equal(v.phase, 'closed')
  assert.match(v.closed, /not enough players/)
  assert.throws(() => barns.join({ code: v0.code, playerId: 'friend-002', name: 'Bo' }), (err) => err.status === 404)

  // a while later the code is gone
  await run(TIMES.closed + 1000, ['host-0001'])
  assert.throws(() => barns.wait({ code: v0.code, playerId: 'host-0001' }), (err) => err.status === 404)
})

test('the wolf comes once a game: rare answers are safe, the rest lose 30% and come back for the next card', async () => {
  const more = [
    { promptId: 'p3', text: 'Name a kitchen tool.' },
    { promptId: 'p4', text: 'Name a colour.' },
    { promptId: 'wolfq', text: 'Name a snack.', wolf: true },
  ]
  const { barns, run, setCode } = setup({ prompts: more })
  const ids = ['host-0001', 'friend-001', 'friend-002', 'friend-003', 'friend-004', 'friend-005']
  const v0 = barns.create({ playerId: ids[0], name: 'Max' })
  setCode(v0.code)
  ids.slice(1).forEach((id, i) => barns.join({ code: v0.code, playerId: id, name: `P${'abcde'[i]}` }))
  barns.options({ code: v0.code, playerId: ids[0], timeSeconds: 10 })
  let v = await barns.start({ code: v0.code, playerId: ids[0] })
  assert.equal(v.round.cards, 4) // the wolf's question isn't one of them

  // play rounds (everyone says Butter) until the wolf comes
  for (let r = 0; r < 4 && v.phase !== 'survive'; r++) {
    await run(TIMES.slam(r + 1), ids)
    for (const side of ['herd', 'stray']) for (const id of ids) await barns.answer({ code: v0.code, playerId: id, side, text: 'butter' })
    await run(TIMES.allIn + 250, ids)
    await run(TIMES.reveal(6), ids)
    v = barns.wait({ code: v0.code, playerId: ids[0] }).now
  }
  assert.equal(v.phase, 'survive')
  const after = v.round.card
  assert.ok([1, 2, 3].includes(after), 'the wolf comes between cards, never after the last')
  const { seats } = v.survival
  assert.equal(seats.length, 2) // a third of 6
  assert.ok(v.survival.remainingMs > 11_000) // longer, to take in what's going on

  const idOf = (seat) => ids.find((id) => barns.wait({ code: v0.code, playerId: id }).now.you === seat)
  const [rare, common] = seats.map(idOf)
  const safeOne = ids.find((id) => !seats.includes(barns.wait({ code: v0.code, playerId: id }).now.you))
  await assert.rejects(barns.answer({ code: v0.code, playerId: safeOne, text: 'kiwi' }), /safe/)
  v = barns.wait({ code: v0.code, playerId: rare }).now
  assert.equal(v.survival.prompt, 'Name a snack.')
  assert.equal(v.survival.picked, true)
  const before = Object.fromEntries(v.players.map((p) => [p.seat, p.score]))
  // typing shows live to everyone; the safe ones can't type
  barns.typing({ code: v0.code, playerId: rare, text: '  ki   w' })
  barns.typing({ code: v0.code, playerId: safeOne, text: 'nope' })
  v = barns.wait({ code: v0.code, playerId: safeOne }).now
  assert.deepEqual(v.survival.drafts, { [seats[0]]: 'ki w' })
  await barns.answer({ code: v0.code, playerId: rare, text: 'kiwi' }) // the rarest: 120
  await barns.answer({ code: v0.code, playerId: common, text: 'butter' }) // the top answer: 30
  await run(TIMES.allIn + 250, ids)
  v = barns.wait({ code: v0.code, playerId: rare }).now
  assert.equal(v.phase, 'fate')
  assert.deepEqual(v.survival.said, { [seats[0]]: 'Kiwi', [seats[1]]: 'Butter' })
  assert.deepEqual(v.survival.drafts, {})
  const fate = Object.fromEntries(v.survival.result.map((r) => [r.seat, r]))
  assert.equal(fate[seats[0]].safe, true)
  assert.equal(fate[seats[0]].lost, 0)
  assert.equal(fate[seats[1]].safe, false)
  assert.equal(fate[seats[1]].lost, Math.max(30, Math.round((before[seats[1]] * 0.3) / 30) * 30))
  assert.deepEqual(v.taken, [seats[1]])
  const score = (seat) => v.players.find((p) => p.seat === seat).score
  assert.equal(score(seats[0]), before[seats[0]])
  assert.equal(score(seats[1]), before[seats[1]] - fate[seats[1]].lost)

  // the next round: everyone's back
  await run(TIMES.fate + 250, ids)
  v = barns.wait({ code: v0.code, playerId: rare }).now
  assert.equal(v.phase, 'slam')
  assert.equal(v.round.card, after + 1)
  assert.deepEqual(v.taken, [])
})

test('a room saved by an older version goes back to its lobby after a restart', async () => {
  const { barns, run, setCode } = setup()
  setCode('ABCD')
  const player = (seat, playerId, name) => ({ seat, playerId, name, color: 'white', score: 65, joinedAt: 0, seenAt: 0, left: false })
  barns.restore([
    {
      code: 'ABCD', version: 9, game: 1, host: 's1', phase: 'board', endsAt: 0, touchedAt: 1_000_000,
      options: { rounds: 5, timeSeconds: 10, wolfChance: 10, packs: PACK_IDS },
      players: [player('s1', 'host-0001', 'Max'), player('s2', 'friend-001', 'Ana')],
      questions: [{ promptId: 'toast', text: 'Name something you put on toast.', label: 'herd' }, { promptId: 'fruit', text: 'Name a fruit.', label: 'stray' }],
      round: 0, answers: {}, reactions: {}, used: [], wolfAt: [], wolfQuestions: [],
      results: [{ groups: [], points: { s1: { room: 35, bonus: 30, total: 65, matches: 1 } }, asleep: [] }],
    },
  ])
  let v = barns.wait({ code: 'ABCD', playerId: 'host-0001' }).now
  assert.deepEqual([v.phase, v.options.cards, v.players.map((p) => p.score)], ['lobby', 4, [0, 0]])
  v = await barns.start({ code: 'ABCD', playerId: 'host-0001' })
  await run(TIMES.slam(1), ['host-0001', 'friend-001'])
  assert.equal(barns.wait({ code: 'ABCD', playerId: 'host-0001' }).now.phase, 'answer')
})

test('dogs: only looks the game can draw and a clean name get through', () => {
  assert.deepEqual(cleanDog({ name: '  Bran <b>9 the very Bold', coat: 'merle', ears: 'floppy', eyes: 'x', neck: ['none'], colour: '__proto__', extra: 1 }), {
    name: 'Bran b the v', coat: 'merle', ears: 'floppy', eyes: 'amber', neck: 'collar', colour: 'red',
  })
  for (const junk of [undefined, null, 5, 'dog', [], { name: {} }]) assert.equal(cleanDog(junk).name, 'Shep')
})

test("the wolf: a dog on guard halves what he takes and wins its owner 30, but only if it's needed", async () => {
  const { barns, run, setCode } = setup({ prompts: [{ promptId: 'p3', text: 'Name a kitchen tool.' }, { promptId: 'wolfq', text: 'Name a snack.', wolf: true }] })
  const ids = ['host-0001', 'friend-001', 'friend-002', 'friend-003', 'friend-004', 'friend-005']
  const { code } = barns.create({ playerId: ids[0], name: 'Max', dog: { name: 'Bran', coat: 'merle' } })
  setCode(code)
  ids.slice(1).forEach((id, i) => barns.join({ code, playerId: id, name: `P${'abcde'[i]}` }))
  const see = (id) => barns.wait({ code, playerId: id }).now
  assert.deepEqual(see(ids[1]).players.map((p) => p.dog.name), ['Bran', 'Shep', 'Shep', 'Shep', 'Shep', 'Shep'])
  assert.equal(barns.dog({ code, playerId: ids[1], dog: { name: 'Moss' } }).players[1].dog.name, 'Moss')
  assert.throws(() => barns.guard({ code, playerId: ids[0], seat: see(ids[1]).you }), /been and gone/)
  await barns.start({ code, playerId: ids[0] })
  for (let r = 0; r < 3 && see(ids[0]).phase !== 'survive'; r++) {
    await run(TIMES.slam(r + 1), ids)
    for (const side of ['herd', 'stray']) for (const id of ids) await barns.answer({ code, playerId: id, side, text: 'butter' })
    await run(TIMES.allIn + 250, ids)
    await run(TIMES.reveal(6), ids)
  }
  let v = see(ids[0])
  assert.equal(v.phase, 'survive')
  const seats = v.survival.seats
  const [rare, caught] = seats.map((s) => ids.find((id) => see(id).you === s))
  const safe = ids.filter((id) => !seats.includes(see(id).you))
  const [a, b, c] = safe.map((id) => see(id).you)
  assert.throws(() => barns.guard({ code, playerId: rare, seat: seats[1] }), /danger yourself/)
  assert.throws(() => barns.guard({ code, playerId: safe[0], seat: b }), /not in danger/)
  barns.guard({ code, playerId: safe[0], seat: seats[0] })
  barns.guard({ code, playerId: safe[2], seat: seats[0] })
  barns.guard({ code, playerId: safe[0], seat: seats[1] }) // changed their mind
  barns.guard({ code, playerId: safe[1], seat: seats[1] })
  v = see(caught)
  assert.deepEqual(v.survival.guards, { [a]: seats[1], [b]: seats[1], [c]: seats[0] })
  const before = Object.fromEntries(v.players.map((p) => [p.seat, p.score]))
  await barns.answer({ code, playerId: rare, text: 'kiwi' })
  await barns.answer({ code, playerId: caught, text: 'butter' })
  await run(TIMES.allIn + 250, ids)
  v = see(caught)
  assert.equal(v.phase, 'fate')
  const [r1, r2] = v.survival.result
  assert.deepEqual([r1.safe, r1.lost, r1.savedBy], [true, 0, []])
  const full = Math.max(30, Math.round((before[seats[1]] * 0.3) / 30) * 30)
  assert.deepEqual([r2.safe, r2.lost, r2.savedBy.sort()], [false, Math.floor(full / 2 / 30) * 30, [a, b].sort()])
  assert.deepEqual(v.taken, []) // saved: not dragged off
  const won = Object.fromEntries(v.players.map((p) => [p.seat, p.score - before[p.seat]]))
  assert.deepEqual([won[a], won[b], won[c], won[seats[1]]], [30, 30, 0, -r2.lost])
  assert.throws(() => barns.guard({ code, playerId: safe[2], seat: seats[1] }), /been and gone/)
})

test('Top Dog: the most friends saved', () => {
  assert.deepEqual(awardsFor([], { a: 1, b: 2 }, { a: 2, b: 1 }).map((x) => [x.id, x.seats, x.about]), [['dog', ['a'], 'Saved 2 friends from the wolf']])
})

test('a public room is in the list of open games; a private one never is', async () => {
  const { barns, run, setCode, clock } = setup()
  const { code } = barns.create({ playerId: 'host-0001', name: 'Max' })
  setCode(code)
  assert.deepEqual(barns.openRooms(), []) // private until the host says so
  barns.join({ code, playerId: 'friend-001', name: 'Ana' })
  assert.throws(() => barns.options({ code, playerId: 'friend-001', public: true }), /Only the host/)
  assert.throws(() => barns.options({ code, playerId: 'host-0001', public: 'yes' }), /public or private/)
  barns.options({ code, playerId: 'host-0001', public: true })
  const [room, ...more] = barns.openRooms()
  assert.equal(more.length, 0)
  assert.deepEqual([room.code, room.host, room.players, room.most, room.colors.length, room.card], [code, 'Max', 2, MAX_PLAYERS, 2, null])
  assert.ok(!JSON.stringify(room).includes('host-0001')) // nobody's player id

  // no rude names among strangers, but a real name with the letters in it is fine
  assert.throws(() => barns.join({ code, playerId: 'friend-009', name: 'Bad Al' }), /different nickname/)
  assert.throws(() => barns.join({ code, playerId: 'friend-009', name: 'W.o.r.s e' }), /different nickname/)
  barns.join({ code, playerId: 'friend-002', name: 'Badger' })

  // a game that's going can still be joined, below the ones waiting to start
  await barns.start({ code, playerId: 'host-0001' })
  assert.equal(barns.openRooms()[0].card, 1)
  const other = barns.create({ playerId: 'other-0001', name: 'Bad' }).code
  barns.options({ code: other, playerId: 'other-0001', public: true })
  assert.deepEqual(barns.openRooms().map((r) => [r.code, r.host]), [[other, 'A shepherd'], [code, 'Max']])

  // its host has gone quiet: it isn't offered
  await run(TIMES.away + 1000)
  assert.deepEqual(barns.openRooms().map((r) => r.code), [code])
  // full: not offered either
  clock.go(1)
  for (let i = 0; i < MAX_PLAYERS - 3; i++) barns.join({ code, playerId: `extra-00${i + 10}`, name: `Extra ${'abcdefghijkl'[i]}` })
  assert.deepEqual(barns.openRooms(), [])
})
