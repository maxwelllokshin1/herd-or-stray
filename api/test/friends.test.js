import { test } from 'node:test'
import assert from 'node:assert/strict'
import { scoreRound, awardsFor } from '../src/friends/scoring.js'
import { packOf, PACK_IDS } from '../src/friends/packs.js'
import { CODE_RE, MAX_PLAYERS, TIMES, cleanNickname, createBarns } from '../src/friends/barn.js'

// ---- scoring ----

test('herd: points for each friend who matched, plus a bonus if it is common worldwide', () => {
  const answers = { a: { answerId: 1, name: 'Butter' }, b: { answerId: 1, name: 'Butter' }, c: { answerId: 1, name: 'Butter' }, d: { answerId: 2, name: 'Jam' }, e: null }
  const { groups, points } = scoreRound({ label: 'herd', answers, world: { 1: 100, 2: 50, 3: 10 } })
  assert.deepEqual(groups.map((g) => [g.name, g.seats.length, g.wolf]), [['Butter', 3, false], ['Jam', 1, true]])
  // 4 answered: 2 of the 3 others matched each Butter -> 70 * 2/3 = 47, plus 30 (the top answer worldwide)
  assert.deepEqual(points.a, { room: 47, bonus: 30, total: 77, matches: 2 })
  // Jam: nobody matched, half as popular as the top -> 15
  assert.deepEqual(points.d, { room: 0, bonus: 15, total: 15, matches: 0 })
  assert.equal(points.e, undefined) // asleep: scores nothing
})

test('stray: full points if nobody matched, split if someone did, plus a bonus if it is rare', () => {
  const answers = { a: { answerId: 1, name: 'Toast' }, b: { answerId: 1, name: 'Toast' }, c: { answerId: 3, name: 'Kiwi' } }
  const { points } = scoreRound({ label: 'stray', answers, world: { 1: 100, 2: 50, 3: 1 } })
  assert.equal(points.c.room, 70)
  assert.equal(points.c.bonus, 30) // nearly nobody worldwide
  assert.equal(points.a.room, 35) // split between the two of them
  assert.equal(points.a.bonus, 0) // the most popular answer worldwide: 1 point -> rounds to 0
})

test('a whole room typing the same obscure answer does not win the herd bonus', () => {
  const answers = { a: { answerId: 9, name: 'Ghee' }, b: { answerId: 9, name: 'Ghee' }, c: { answerId: 9, name: 'Ghee' } }
  const { points } = scoreRound({ label: 'herd', answers, world: { 1: 1000, 9: 1 } })
  assert.equal(points.a.room, 70)
  assert.equal(points.a.bonus, 0)
})

test('awards: Chief Shepherd, Lone Wolf of the Night, Wool Twins', () => {
  const r1 = scoreRound({ label: 'herd', answers: { a: { answerId: 1, name: 'X' }, b: { answerId: 1, name: 'X' }, c: { answerId: 2, name: 'Y' } }, world: {} })
  const r2 = scoreRound({ label: 'stray', answers: { a: { answerId: 1, name: 'X' }, b: { answerId: 1, name: 'X' }, c: { answerId: 3, name: 'Z' } }, world: {} })
  const awards = awardsFor([r1, r2], { a: 100, b: 90, c: 150 })
  const by = Object.fromEntries(awards.map((x) => [x.id, x]))
  assert.deepEqual(by.shepherd.seats, ['a']) // a and b tie on matches; a scored more
  assert.deepEqual(by.wolf.seats, ['c'])
  assert.equal(by.wolf.count, 2)
  assert.deepEqual(by.twins.seats.sort(), ['a', 'b'])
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
    { promptId: 'toast', text: 'Name something you put on toast.', label: 'herd' },
    { promptId: 'fruit', text: 'Name a fruit.', label: 'stray' },
    ...extra,
  ]
  const tallies = []
  const ANSWERS = { butter: [1, 'Butter'], jam: [2, 'Jam'], kiwi: [3, 'Kiwi'], apple: [4, 'Apple'] }
  const barns = createBarns({
    now: clock.now,
    pickQuestions: async ({ rounds, label, used = [] }) => prompts.filter((p) => (!label || p.label === label) && !used.includes(p.promptId) && !p.wolf).slice(0, rounds).concat(label ? prompts.filter((p) => p.wolf).slice(0, rounds) : []).slice(-rounds),
    judge: async (_id, text) => {
      const hit = ANSWERS[text.trim().toLowerCase()]
      if (text === 'jamm') return { status: 'suggest', suggestion: 'Jam' }
      return hit ? { status: 'match', answerId: hit[0], name: hit[1] } : { status: 'retry', reason: 'not_listed' }
    },
    worldCounts: async () => ({ 1: 100, 2: 50, 3: 2, 4: 80 }),
    answerName: async (id) => Object.values(ANSWERS).find(([n]) => String(n) === String(id))?.[1] ?? null,
    tally: async (list) => void tallies.push(...list),
    random,
    blocked: ['bad'],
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

test('a barn: create, join, options, play two rounds, awards, play again', async () => {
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
  assert.throws(() => barns.options({ code: v0.code, playerId: host, rounds: 7 }), /5, 8 or 12/)
  assert.throws(() => barns.options({ code: v0.code, playerId: host, wolfChance: 25 }), /wolf chances/)
  assert.equal(barns.options({ code: v0.code, playerId: host, wolfChance: 4 }).options.wolfChance, 4)
  barns.options({ code: v0.code, playerId: host, rounds: 5, timeSeconds: 10, packs: ['food', 'everyday'] })

  let v = await barns.start({ code: v0.code, playerId: host })
  assert.equal(v.phase, 'slam')
  assert.equal(v.round.number, 1)
  assert.equal(v.round.of, 2) // only 2 prompts to pick from
  assert.equal(v.round.prompt, null) // the label slams in first
  await run(TIMES.slam)
  v = barns.wait({ code: v0.code, playerId: host }).now
  assert.equal(v.phase, 'answer')
  assert.equal(v.round.limitMs, 11_000) // 10s + the 1s grayed-out start

  assert.deepEqual(await barns.answer({ code: v0.code, playerId: host, text: 'nope' }), { status: 'retry', reason: 'not_listed' })
  assert.equal((await barns.answer({ code: v0.code, playerId: 'friend-001', text: 'jamm' })).status, 'suggest')
  assert.equal((await barns.answer({ code: v0.code, playerId: host, text: 'Butter' })).status, 'locked')
  assert.equal((await barns.answer({ code: v0.code, playerId: 'friend-001', text: 'butter' })).answer, 'Butter')
  assert.equal((await barns.answer({ code: v0.code, playerId: 'friend-002', text: 'jam' })).answer, 'Jam')
  // everyone's in: the reveal comes early
  await run(TIMES.allIn + 250)
  v = barns.wait({ code: v0.code, playerId: host }).now
  assert.equal(v.phase, 'reveal')
  assert.deepEqual(v.result.groups.map((g) => [g.name, g.seats.length, g.wolf]), [['Butter', 2, false], ['Jam', 1, true]])
  const me = v.you
  assert.equal(v.result.points[me].total, 35 + 30) // 1 of the 2 others matched
  // the world's answers ride on the main flock: its favourite and its most unique
  assert.equal(v.result.world.top.name, 'Butter')
  assert.equal(v.result.world.top.share, 100 / 232)
  assert.equal(v.result.world.rarest.name, 'Kiwi')

  // likes: a sheep (there's no wolf vote)
  assert.throws(() => barns.react({ code: v0.code, playerId: host, key: '2', emoji: 'wolf' }), /sheep/)
  barns.react({ code: v0.code, playerId: 'friend-001', key: '2', emoji: 'sheep' })
  v = barns.react({ code: v0.code, playerId: host, key: '2', emoji: 'sheep' })
  assert.equal(v.result.reactions['2'].sheep, 2)
  assert.deepEqual(v.result.reactions['2'].mine, ['sheep'])
  v = barns.react({ code: v0.code, playerId: host, key: '2', emoji: 'sheep' }) // tap again: taken back
  assert.equal(v.result.reactions['2'].sheep, 1)
  // every answer and like went to the worldwide counts
  const answered = tallies.filter((t) => t.kind === 'answer')
  assert.deepEqual(answered.map((t) => [t.playerId, t.promptId, t.answerId]).sort(), [['friend-001', 'toast', 1], ['friend-002', 'toast', 2], ['host-0001', 'toast', 1]])
  assert.deepEqual(tallies.filter((t) => t.kind === 'like').map((t) => [t.playerId, t.answerId]), [['friend-001', 2], ['host-0001', 2]])

  // the host skips ahead to the board, then round 2
  v = await barns.next({ code: v0.code, playerId: host })
  assert.equal(v.phase, 'board')
  v = await barns.next({ code: v0.code, playerId: host })
  assert.equal(v.phase, 'slam')
  assert.equal(v.round.number, 2)
  await run(TIMES.slam)
  // only two answer; the third runs out of time
  await barns.answer({ code: v0.code, playerId: host, text: 'kiwi' })
  await barns.answer({ code: v0.code, playerId: 'friend-001', text: 'apple' })
  await run(11_000 + TIMES.grace + 250)
  v = barns.wait({ code: v0.code, playerId: host }).now
  assert.equal(v.phase, 'reveal')
  assert.equal(v.result.asleep.length, 1)
  await run(TIMES.reveal(2) + TIMES.board + 500)
  v = barns.wait({ code: v0.code, playerId: host }).now
  assert.equal(v.phase, 'end')
  assert.ok(v.awards.some((a) => a.id === 'twins'))
  // what everyone said, round by round
  assert.equal(v.history.length, 2)
  assert.equal(v.history[0].prompt, 'Name something you put on toast.')
  assert.equal(v.history[0].answers[me], 'Butter')
  assert.equal(v.history[1].answers[me], 'Kiwi')
  assert.equal(v.players.find((p) => p.seat === me).score, 65 + 70 + 29)

  v = barns.again({ code: v0.code, playerId: host })
  assert.equal(v.phase, 'lobby')
  assert.equal(v.game, 2)
  assert.ok(v.players.every((p) => p.score === 0))
  assert.equal(v.players.length, 3)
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

test('the wolf comes once a game: rare answers are safe, the rest lose 30% and come back next round', async () => {
  const more = [
    { promptId: 'p3', text: 'Name a kitchen tool.', label: 'herd' },
    { promptId: 'p4', text: 'Name a colour.', label: 'stray' },
    { promptId: 'wolfq', text: 'Name a snack.', label: 'stray', wolf: true },
  ]
  const { barns, run, setCode } = setup({ prompts: more })
  const ids = ['host-0001', 'friend-001', 'friend-002', 'friend-003', 'friend-004', 'friend-005']
  const v0 = barns.create({ playerId: ids[0], name: 'Max' })
  setCode(v0.code)
  ids.slice(1).forEach((id, i) => barns.join({ code: v0.code, playerId: id, name: `P${'abcde'[i]}` }))
  barns.options({ code: v0.code, playerId: ids[0], timeSeconds: 10 })
  let v = await barns.start({ code: v0.code, playerId: ids[0] })
  assert.equal(v.round.of, 4) // the wolf's question isn't one of the rounds

  // play rounds (everyone says Butter) until the wolf comes
  for (let r = 0; r < 4 && v.phase !== 'danger'; r++) {
    await run(TIMES.slam, ids)
    for (const id of ids) await barns.answer({ code: v0.code, playerId: id, text: 'butter' })
    await run(TIMES.allIn + 250, ids)
    await run(TIMES.reveal(1) + TIMES.board + 250, ids)
    v = barns.wait({ code: v0.code, playerId: ids[0] }).now
  }
  assert.equal(v.phase, 'danger')
  const after = v.round.number
  assert.ok(after >= 2 && after <= 3, 'the wolf comes in the middle of the game')
  const { seats } = v.survival
  assert.equal(seats.length, 2) // a third of 6
  assert.equal(v.survival.prompt, null)

  await run(TIMES.danger, ids)
  const idOf = (seat) => ids.find((id) => barns.wait({ code: v0.code, playerId: id }).now.you === seat)
  const [rare, common] = seats.map(idOf)
  const safeOne = ids.find((id) => !seats.includes(barns.wait({ code: v0.code, playerId: id }).now.you))
  await assert.rejects(barns.answer({ code: v0.code, playerId: safeOne, text: 'kiwi' }), /safe/)
  v = barns.wait({ code: v0.code, playerId: rare }).now
  assert.equal(v.phase, 'survive')
  assert.equal(v.survival.prompt, 'Name a snack.')
  assert.equal(v.survival.picked, true)
  const before = Object.fromEntries(v.players.map((p) => [p.seat, p.score]))
  // typing shows live to everyone; the safe ones can't type
  barns.typing({ code: v0.code, playerId: rare, text: '  ki   w' })
  barns.typing({ code: v0.code, playerId: safeOne, text: 'nope' })
  v = barns.wait({ code: v0.code, playerId: safeOne }).now
  assert.deepEqual(v.survival.drafts, { [seats[0]]: 'ki w' })
  await barns.answer({ code: v0.code, playerId: rare, text: 'kiwi' }) // 2 of 100: a Stray score of 98
  await barns.answer({ code: v0.code, playerId: common, text: 'butter' }) // the top answer: 1
  await run(TIMES.allIn + 250, ids)
  v = barns.wait({ code: v0.code, playerId: rare }).now
  assert.equal(v.phase, 'fate')
  assert.deepEqual(v.survival.said, { [seats[0]]: 'Kiwi', [seats[1]]: 'Butter' })
  assert.deepEqual(v.survival.drafts, {})
  const fate = Object.fromEntries(v.survival.result.map((r) => [r.seat, r]))
  assert.equal(fate[seats[0]].safe, true)
  assert.equal(fate[seats[0]].lost, 0)
  assert.equal(fate[seats[1]].safe, false)
  assert.equal(fate[seats[1]].lost, Math.round(before[seats[1]] * 0.3))
  assert.deepEqual(v.taken, [seats[1]])
  const score = (seat) => v.players.find((p) => p.seat === seat).score
  assert.equal(score(seats[0]), before[seats[0]])
  assert.equal(score(seats[1]), before[seats[1]] - fate[seats[1]].lost)

  // the next round: everyone's back
  await run(TIMES.fate + 250, ids)
  v = barns.wait({ code: v0.code, playerId: rare }).now
  assert.equal(v.phase, 'slam')
  assert.equal(v.round.number, after + 1)
  assert.deepEqual(v.taken, [])
})
