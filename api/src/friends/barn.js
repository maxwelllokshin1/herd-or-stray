// Friends mode: a "barn" is a room of 2 to 12 players on their own phones.
//
//   lobby   the host has a 4-letter code; friends join with it and a
//           nickname, then pick a sheep colour. The host picks the cards
//           (3, 4 or 6), the seconds per side, the packs and how often
//           the wolf comes (WOLF_CHOICES). A room is private (you need its
//           code) unless the host makes it public: then it's in the list of
//           open games on the title screen (openRooms), for anyone to join.
//
// Every card is one question asked both ways, like the daily: Herd, then the card
// turns over for Stray. The last card is golden (double points). A card takes
// three steps:
//
//   slam    the card is dealt: which one it is
//   answer  everyone answers its Herd side, and the moment they have (or their
//           time is up) their own card turns over to the Stray side, with the
//           same time again. It ends once everyone is through both sides
//   reveal  what everyone said on both sides, their points, and the leaderboard.
//           Players can like an answer (a sheep), which also counts toward it
//           worldwide.
//
// and between cards the wolf comes: the host's chance (10% down to 2%) after
// each card but the last, and always at least once:
//
//     survive   a few players are picked at random and get a Stray question. An
//               answer worth 90 or more and they're safe, and get nothing.
//               Everyone else can send their sheepdog to guard one of them
//     fate      the rest are dragged off by the wolf and lose 30% of their
//               points (to the nearest 30). They're back for the next card.
//               One with a dog guarding them is saved: they lose half that, and
//               whoever sent the dog wins 30.
//   end     awards, and "play again" with the same room
//   closed  once a game has started, everyone but one left: the room ends
//           ("not enough players"), and the code stops working a bit later
//
// Players are known by the id their browser keeps (x-player-id), so a refresh
// puts you back in your seat. Other players only ever see a seat id, never
// that id. If the host leaves (or stops answering for a while) the next player
// in takes over.
//
// Barns live in memory and are copied to the database (see store in
// routes.js), so a restart or a deploy doesn't end a game. Clients keep up by
// long polling: a request waits until something in the barn changes.
import { GOLDEN, STEP, scoreRound, awardsFor } from './scoring.js'
import { crowdOf, judgeAnswer } from '../daily/scoring.js'
import { cleanDog } from './dog.js'
import { PACKS, PACK_IDS } from './packs.js'

export const SIDES = ['herd', 'stray']
const SHAPE = 2 // how a game is saved: goes up when an older one can't carry on

export const CODE_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ' // no O, I or L: they look like 0, 1 and each other
export const CODE_RE = /^[ABCDEFGHJKMNPQRSTUVWXYZ]{4}$/
export const MIN_PLAYERS = 2
export const MAX_PLAYERS = 12
export const CARD_CHOICES = [3, 4, 6]
export const CARDS_DEFAULT = 4
export const TIME_CHOICES_S = [10, 15, 20, 30, 45, 60]
export const COLORS = ['white', 'cream', 'grey', 'charcoal', 'pink', 'sky', 'mint', 'lilac', 'butter', 'peach', 'cocoa', 'berry', 'clover', 'atlantic', 'heather', 'speckle', 'raddle', 'jacob', 'turf', 'sunset', 'tricolour', 'starry', 'rainbow', 'gold']
export const LISTED_ROOMS = 30 // the most public rooms shown at once
export const REACTIONS = ['sheep'] // a like
export const SURVIVE_AT = 90 // the Stray points that keeps you safe from the wolf
export const WOLF_TAKES = 0.3 // of your points, if it gets you
export const DOG_SAVES = 0.5 // of that, if a dog was guarding you
export const GUARD_WINS = STEP // for whoever sent the dog
// the chance (in %) the wolf comes after each round in the middle of a game,
// the host's pick (and the wolf comes at least once whatever it is)
export const WOLF_CHOICES = [10, 8, 6, 4, 2]
export const WOLF_DEFAULT = 10

export const TIMES = {
  // the first card stays long enough to read what the two sides are
  slam: (card = 1) => (card === 1 ? 5000 : 1800),
  // from an answer (or from running out of time) to the Stray side being up: the
  // green flash, the slap and the turn (web/src/daily/moves.js)
  flip: 2200,
  flipLate: 3400,
  cooldown: 1000, // the answer box is grayed out this long, so the round is that much longer
  grace: 1500, // slack for a slow phone
  allIn: 900, // once everyone has answered, the reveal comes this soon
  reveal: (players) => Math.min(24_000, 13_000 + 900 * players),
  scare: 5000, // the wolf's question comes with this much longer, to take in what's going on
  fate: 8000, // the wolf drags the unlucky ones away
  closed: 2 * 60_000, // an ended room still answers this long (so every phone hears why), then it's gone
  away: 35_000, // no word from a phone this long: shown as away (and loses the host)
  idle: 3 * 60 * 60_000, // a barn nobody has touched this long is closed
  poll: 20_000,
}

export class BarnError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

/** A name as people write it (letters in any language, spaces, ' - .), up to 16. */
export const cleanNickname = (value) =>
  String(value ?? '')
    .normalize('NFC')
    .replace(/[^\p{L}\p{M}' .’-]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 16)
    .trim()

/**
 * The barns. Everything outside the game itself is passed in, so tests can
 * run it without a database:
 *   pickQuestions({ count, packs, used, label })
 *                                           -> [{ promptId, text, example }]: prompts to ask both
 *                                              ways (or, with label 'stray', the wolf's);
 *                                              example: { answerId, name } given away, or null
 *   judge(promptId, text)                   -> { status: 'match', answerId, name } | { status: 'suggest', suggestion }
 *                                              | { status: 'retry', reason, why }
 *   worldCounts(promptId)                   -> { answerId: count }
 *   answerName(answerId)                    -> the answer's name (optional)
 *   tally([{ playerId, promptId, answerId, kind }])
 *                                           -> answers given and liked add to the
 *                                              worldwide counts (kind: answer | like)
 *   store                                   -> { save(code, state), remove(code) } (optional)
 *   blocked                                 -> words a code must not spell
 *   rudeNames                               -> { whole, anywhere }: words a nickname
 *                                              can't have in a public room
 */
/** A half-typed answer, shown live: one line, kept short. */
const cleanDraft = (text) => String(text ?? '').replace(/\s+/g, ' ').trimStart().slice(0, 40)

export function createBarns({ pickQuestions, judge, worldCounts, answerName = async () => null, tally = async () => {}, store, blocked = [], rudeNames = { whole: [], anywhere: [] }, now = Date.now, random = Math.random }) {
  const barns = new Map()
  const waiters = new Map() // code -> Set of { playerId, done(view) }
  const dirty = new Set()
  const rude = blocked.filter((w) => /^[a-z]{3,4}$/.test(w))
  // (mostly whole words, so nobody's real name is caught by the letters inside it)
  const rudeName = (name) => {
    const plain = name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    const letters = plain.replace(/[^\p{L}]/gu, '') // (so spaces and dots don't hide one)
    return plain.split(/[^\p{L}]+/u).some((w) => rudeNames.whole.includes(w)) || rudeNames.anywhere.some((w) => letters.includes(w))
  }

  const pick = (s) => s[Math.floor(random() * s.length)]
  const shuffled = (list) => {
    const a = [...list]
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1))
      ;[a[i], a[j]] = [a[j], a[i]]
    }
    return a
  }
  const addToWorld = (list) => {
    if (list.length) tally(list).catch?.((err) => console.error('[barn] tally', err.message))
  }
  const seatId = () => Array.from({ length: 6 }, () => pick('abcdefghjkmnpqrstuvwxyz23456789')).join('')

  function newCode() {
    for (let i = 0; i < 1000; i++) {
      const code = Array.from({ length: 4 }, () => pick(CODE_LETTERS)).join('')
      if (barns.has(code)) continue
      if (rude.some((w) => code.toLowerCase().includes(w))) continue
      return code
    }
    throw new BarnError(503, 'Every room is full right now. Try again in a minute!')
  }

  function find(code, { closed = false } = {}) {
    const barn = barns.get(String(code ?? '').toUpperCase())
    if (barn?.phase === 'closed' && !closed) throw new BarnError(404, 'That room ended: not enough players.')
    if (!barn) throw new BarnError(404, "There's no room with that code. Check the letters?")
    return barn
  }

  const seated = (barn) => barn.players.filter((p) => !p.left)
  const isAway = (p) => now() - p.seenAt > TIMES.away
  const playing = (barn) => seated(barn).filter((p) => !isAway(p))
  const seatOf = (barn, playerId) => barn.players.find((p) => p.playerId === playerId && !p.left)

  function me(barn, playerId) {
    const p = seatOf(barn, playerId)
    if (!p) throw new BarnError(403, "You're not in this room")
    p.seenAt = now()
    return p
  }

  function hostOnly(barn, playerId) {
    const p = me(barn, playerId)
    if (p.seat !== barn.host) throw new BarnError(403, 'Only the host can do that')
    return p
  }

  // the host is gone or away: the next player in (by when they joined) takes over
  function checkHost(barn) {
    const host = barn.players.find((p) => p.seat === barn.host && !p.left)
    if (host && !isAway(host)) return false
    const next = playing(barn)[0] ?? (host ? null : seated(barn)[0])
    if (!next || next.seat === barn.host) return false
    barn.host = next.seat
    return true
  }

  // ---- changes: every one bumps the version and wakes the waiting phones ----

  function changed(barn) {
    barn.version++
    barn.touchedAt = now()
    dirty.add(barn.code)
    const list = waiters.get(barn.code)
    if (!list) return
    waiters.delete(barn.code)
    for (const w of list) w.done(view(barn, w.playerId))
  }

  function setPhase(barn, phase, ms) {
    barn.phase = phase
    barn.endsAt = ms == null ? null : now() + ms
  }

  // ---- the game ----

  async function openRound(barn, index) {
    barn.round = index
    barn.answers = { herd: {}, stray: {} }
    barn.reactions = {}
    barn.survival = null
    barn.taken = [] // the wolf's sheep come back
    setPhase(barn, 'slam', TIMES.slam(index + 1))
  }

  function answerMs(barn) {
    return barn.options.timeSeconds * 1000 + TIMES.cooldown
  }

  // each player's own clock: when a side of the card is up for them, and when their time on it ends
  const sideStarts = (barn, seat, side) => {
    if (side === 'herd') return barn.openedAt
    const herd = barn.answers.herd[seat]
    return herd ? herd.at + TIMES.flip : barn.openedAt + answerMs(barn) + TIMES.flipLate
  }
  const sideEnds = (barn, seat, side) => sideStarts(barn, seat, side) + answerMs(barn)
  const sideOf = (barn, seat) => (barn.answers.herd[seat] || now() > sideEnds(barn, seat, 'herd') + TIMES.grace ? 'stray' : 'herd')
  // through both sides
  const isDone = (barn, seat) => !!barn.answers.stray[seat] || now() > sideEnds(barn, seat, 'stray') + TIMES.grace
  /** Everyone's through the card: on to the reveal. True if that's news. */
  function hurry(barn) {
    const here = playing(barn)
    if (barn.phase !== 'answer' || !here.length || !here.every((p) => isDone(barn, p.seat))) return false
    const soon = now() + TIMES.allIn
    if (barn.endsAt <= soon) return false
    barn.endsAt = soon
    return true
  }

  async function reveal(barn) {
    const q = barn.questions[barn.round]
    const round = barn.round
    let world = {}
    try {
      world = await worldCounts(q.promptId)
    } catch (err) {
      console.error('[barn] world counts', err.message) // scored on the room alone
    }
    const best = await worldBest(world, q.example?.answerId)
    if (barn.phase !== 'answer' || barn.round !== round) return // moved on while waiting
    const both = {}
    for (const side of SIDES) {
      const said = barn.answers[side]
      const answers = Object.fromEntries(seated(barn).map((p) => [p.seat, said[p.seat] ?? null]))
      const result = scoreRound({ label: side, answers, world, example: q.example?.answerId, times: q.golden ? GOLDEN : 1 })
      result.card = round + 1
      result.world = best
      // seats that didn't answer this side: asleep, 0 points
      result.asleep = seated(barn).filter((p) => !said[p.seat]).map((p) => p.seat)
      for (const p of seated(barn)) p.score += result.points[p.seat]?.total ?? 0
      both[side] = result
    }
    barn.results[round] = both
    // (Stray answers were picked for being rare: they'd blur what most people say.
    // The example was given away, so it says nothing either)
    addToWorld(
      seated(barn)
        .filter((p) => barn.answers.herd[p.seat] && barn.answers.herd[p.seat].answerId !== q.example?.answerId)
        .map((p) => ({ playerId: p.playerId, promptId: q.promptId, answerId: barn.answers.herd[p.seat].answerId, kind: 'answer' })),
    )
    barn.reactions = {}
    setPhase(barn, 'reveal', TIMES.reveal(seated(barn).length))
  }

  /**
   * The world's answers to a question: the most popular (and its share, which
   * sets how far off a flock has to be to split away) and the most unique one.
   * Not the example: that one's no use to anybody.
   */
  async function worldBest(world, example) {
    const everyone = Object.entries(world).map(([id, n]) => [id, Number(n)]).filter(([, n]) => n > 0)
    const total = crowdOf(everyone.map(([, n]) => n))
    const counts = everyone.filter(([id]) => String(id) !== String(example))
    if (!counts.length) return null
    const most = counts.reduce((a, b) => (b[1] > a[1] ? b : a))
    const least = Math.min(...counts.map(([, n]) => n))
    const rare = counts.filter(([, n]) => n === least)
    const pick = rare[Math.floor(random() * rare.length)]
    const named = async ([id, n]) => {
      let name = null
      try {
        name = await answerName(id)
      } catch (err) {
        console.error('[barn] answer name', err.message)
      }
      return { name, share: n / total }
    }
    return { top: await named(most), rarest: await named(pick) }
  }

  // ---- survival: the wolf comes ----

  // the wolf comes after this round (its index), if one's planned and there's a question for it
  const wolfAfter = (barn, index) => (barn.wolfAt ?? []).includes(index) && barn.wolfQuestions?.length > 0

  const surviveMs = (barn) => answerMs(barn) + TIMES.scare

  function openSurvival(barn) {
    const pool = playing(barn).length ? playing(barn) : seated(barn)
    const n = Math.max(1, Math.min(pool.length - 1 || 1, Math.round(pool.length / 3)))
    barn.survival = {
      question: barn.wolfQuestions.shift(),
      seats: shuffled(pool)
        .slice(0, n)
        .map((p) => p.seat),
      answers: {},
      drafts: {},
      guards: {}, // who sent their dog -> who it's guarding
      openedAt: now(),
      result: null,
    }
    setPhase(barn, 'survive', surviveMs(barn) + TIMES.grace)
  }

  // the players (still here) whose dogs are guarding `seat`
  const guardsOf = (barn, seat) => seated(barn).map((p) => p.seat).filter((s) => barn.survival.guards?.[s] === seat)

  async function judgeSurvival(barn) {
    const sv = barn.survival
    let world = {}
    try {
      world = await worldCounts(sv.question.promptId)
    } catch (err) {
      console.error('[barn] world counts', err.message)
    }
    if (barn.phase !== 'survive' || barn.survival !== sv) return
    const rows = Object.entries(world).map(([id, n]) => ({ id, count: Number(n) }))
    sv.result = sv.seats.map((seat) => {
      const a = sv.answers[seat]
      const p = barn.players.find((x) => x.seat === seat)
      let points = null
      if (a) {
        const all = world[a.answerId] == null ? [...rows, { id: a.answerId, count: 0 }] : rows
        // (no worldwide counts to go by: the benefit of the doubt)
        points = rows.some((x) => x.count > 0) ? judgeAnswer('stray', a.answerId, all, sv.question.example?.answerId).points : SURVIVE_AT
      }
      const safe = points != null && points >= SURVIVE_AT
      // (in whole steps, so scores stay easy to add up)
      let lost = safe || !p?.score ? 0 : Math.max(STEP, Math.round((p.score * WOLF_TAKES) / STEP) * STEP)
      const savedBy = safe ? [] : guardsOf(barn, seat)
      if (savedBy.length) lost = Math.floor((lost * DOG_SAVES) / STEP) * STEP
      if (p) p.score -= lost
      return { seat, answer: a?.name ?? null, points, safe, lost, savedBy }
    })
    // (after everyone's losses, which go by the scores from before the wolf)
    barn.rescues ??= {}
    for (const seat of sv.result.flatMap((r) => r.savedBy)) {
      barn.players.find((p) => p.seat === seat).score += GUARD_WINS
      barn.rescues[seat] = (barn.rescues[seat] ?? 0) + 1
    }
    barn.taken = sv.result.filter((r) => !r.safe && !r.savedBy.length).map((r) => r.seat)
    setPhase(barn, 'fate', TIMES.fate)
  }

  function finish(barn) {
    const scores = Object.fromEntries(barn.players.map((p) => [p.seat, p.score]))
    barn.awards = awardsFor(barn.results.filter(Boolean).flatMap((r) => SIDES.map((side) => r[side])), scores, barn.rescues)
    setPhase(barn, 'end', null)
  }

  /** Moves a barn on to its next phase. */
  async function advance(barn) {
    if (barn.busy) return
    barn.busy = true
    try {
      if (barn.phase === 'slam') {
        barn.openedAt = now()
        setPhase(barn, 'answer', 2 * answerMs(barn) + TIMES.flipLate + TIMES.grace)
      } else if (barn.phase === 'answer') await reveal(barn)
      else if (barn.phase === 'reveal') {
        if (barn.round + 1 >= barn.questions.length) finish(barn)
        else if (wolfAfter(barn, barn.round)) openSurvival(barn)
        else await openRound(barn, barn.round + 1)
      } else if (barn.phase === 'survive') await judgeSurvival(barn)
      else if (barn.phase === 'fate') await openRound(barn, barn.round + 1)
      else return
      changed(barn)
    } finally {
      barn.busy = false
    }
  }

  // ---- what a phone sees ----

  function view(barn, playerId) {
    const you = seatOf(barn, playerId)
    const q = barn.questions[barn.round]
    const inRound = barn.phase !== 'lobby' && barn.phase !== 'end' && q
    const result = barn.phase === 'reveal' && barn.results[barn.round]
    const likesOf = (side) =>
      Object.fromEntries(
        result[side].groups.map((g) => {
          const r = barn.reactions[`${side}:${g.key}`]
          return [g.key, { sheep: r?.sheep.length ?? 0, mine: REACTIONS.filter((e) => you && r?.[e]?.includes(you.seat)) }]
        }),
      )
    const sv = barn.survival
    const survival =
      sv && ['survive', 'fate'].includes(barn.phase)
        ? {
            seats: sv.seats,
            picked: !!you && sv.seats.includes(you.seat),
            prompt: sv.question.text,
            example: sv.question.example?.name ?? null,
            answered: sv.seats.filter((s) => sv.answers[s]),
            // what the players in danger are typing, live, and what they locked in
            drafts: barn.phase === 'survive' ? { ...(sv.drafts ?? {}) } : {},
            said: Object.fromEntries(sv.seats.filter((s) => sv.answers[s]).map((s) => [s, sv.answers[s].name])),
            yours: you ? (sv.answers[you.seat]?.name ?? null) : null,
            ...(barn.phase === 'survive' && {
              limitMs: surviveMs(barn),
              remainingMs: Math.max(0, sv.openedAt + surviveMs(barn) - now()),
            }),
            result: barn.phase === 'fate' ? sv.result : null,
            surviveAt: SURVIVE_AT,
            wolfTakes: WOLF_TAKES,
            guards: Object.fromEntries(sv.seats.flatMap((s) => guardsOf(barn, s).map((g) => [g, s]))),
            guardWins: GUARD_WINS,
          }
        : null
    return {
      code: barn.code,
      version: barn.version,
      game: barn.game,
      you: you?.seat ?? null,
      host: barn.host,
      phase: barn.phase,
      endsInMs: barn.endsAt == null ? null : Math.max(0, barn.endsAt - now()),
      options: barn.options,
      players: seated(barn).map((p) => ({
        seat: p.seat,
        name: p.name,
        color: p.color,
        dog: p.dog ?? cleanDog(),
        score: p.score,
        away: isAway(p),
        answered: (barn.phase === 'answer' && isDone(barn, p.seat)) || (barn.phase === 'survive' && !!sv?.answers[p.seat]),
      })),
      round: inRound
        ? {
            card: barn.round + 1,
            cards: barn.questions.length,
            golden: !!q.golden,
            prompt: barn.phase === 'slam' ? null : q.text,
            example: barn.phase === 'slam' ? null : (q.example?.name ?? null),
            ...(barn.phase === 'answer' && {
              limitMs: answerMs(barn), // a side
              // how long you have left, for each side of your card
              leftMs: Object.fromEntries(SIDES.map((side) => [side, you ? Math.max(0, sideEnds(barn, you.seat, side) - now()) : 0])),
              yours: you ? Object.fromEntries(SIDES.map((side) => [side, barn.answers[side][you.seat]?.name ?? null])) : null,
              side: you ? sideOf(barn, you.seat) : 'herd',
            }),
          }
        : null,
      // what everyone said on each side of the card, and what it was worth
      result: result
        ? Object.fromEntries(
            SIDES.map((side) => {
              const { groups, points, asleep, world } = result[side]
              return [side, { groups, points, asleep, world, reactions: likesOf(side) }]
            }),
          )
        : null,
      awards: barn.phase === 'end' ? barn.awards : null,
      // every round's answers, to read back at the end
      history:
        barn.phase === 'end'
          ? barn.results.flatMap((r, i) =>
              SIDES.map((side) => ({
                prompt: barn.questions[i].text,
                label: side,
                card: i + 1,
                golden: !!barn.questions[i].golden,
                answers: Object.fromEntries(r[side].groups.flatMap((g) => g.seats.map((s) => [s, g.name]))),
              })),
            )
          : null,
      closed: barn.phase === 'closed' ? barn.closedReason : null,
      survival,
      taken: barn.taken ?? [],
      packs: barn.phase === 'lobby' ? PACKS.map(({ id, name }) => ({ id, name })) : null,
    }
  }

  // ---- actions ----

  function join(barn, playerId, rawName, rawDog) {
    const name = cleanNickname(rawName)
    if (!name) throw new BarnError(400, 'Pick a nickname first')
    // (strangers can see it)
    if (barn.options.public && rudeName(name)) throw new BarnError(400, 'Pick a different nickname: this is a public room.')
    const dog = cleanDog(rawDog)
    const back = barn.players.find((p) => p.playerId === playerId)
    if (seated(barn).some((p) => p.playerId !== playerId && p.name.toLowerCase() === name.toLowerCase())) {
      throw new BarnError(409, `Someone here is already called ${name}. Try another nickname!`)
    }
    if (back && !back.left) {
      back.name = name
      back.dog = dog
      back.seenAt = now()
      return back
    }
    if (seated(barn).length >= MAX_PLAYERS) throw new BarnError(409, `This room is full (${MAX_PLAYERS} players).`)
    const taken = new Set(seated(barn).map((p) => p.color))
    const color = back && !taken.has(back.color) ? back.color : (COLORS.find((c) => !taken.has(c)) ?? COLORS[0])
    if (back) {
      // left and came back: same seat, score kept
      Object.assign(back, { left: false, name, color, dog, seenAt: now() })
      return back
    }
    const p = { seat: seatId(), playerId, name, color, dog, score: 0, joinedAt: now(), seenAt: now(), left: false }
    barn.players.push(p)
    return p
  }

  /** An answer to the wolf's question: only the players in danger answer. */
  async function answerSurvival(barn, p, text) {
    const sv = barn.survival
    if (!sv.seats.includes(p.seat)) throw new BarnError(409, "You're safe this time. Watch!")
    if (sv.answers[p.seat]) return { status: 'locked', answer: sv.answers[p.seat].name }
    const input = String(text ?? '').slice(0, 80)
    if (!input.trim()) return { status: 'retry', reason: 'empty' }
    if (now() > sv.openedAt + surviveMs(barn) + TIMES.grace) return { status: 'locked', timedOut: true }
    const verdict = await judge(sv.question.promptId, input)
    if (barn.phase !== 'survive' || barn.survival !== sv) return { status: 'locked', timedOut: true }
    if (verdict.status !== 'match') return verdict
    if (sv.answers[p.seat]) return { status: 'locked', answer: sv.answers[p.seat].name }
    sv.answers[p.seat] = { answerId: verdict.answerId, name: verdict.name, input, at: now() }
    const live = sv.seats.filter((s) => playing(barn).some((x) => x.seat === s))
    if (live.every((s) => sv.answers[s])) barn.endsAt = Math.min(barn.endsAt, now() + TIMES.allIn)
    changed(barn)
    return { status: 'locked', answer: verdict.name }
  }

  const api = {
    create({ playerId, name, dog }) {
      const code = newCode()
      const barn = {
        code,
        shape: SHAPE,
        version: 0,
        game: 1,
        host: null,
        phase: 'lobby',
        endsAt: null,
        options: { cards: CARDS_DEFAULT, timeSeconds: 20, wolfChance: WOLF_DEFAULT, packs: [...PACK_IDS], public: false },
        players: [],
        questions: [],
        round: 0,
        answers: {},
        results: [],
        reactions: {},
        used: [],
        createdAt: now(),
        touchedAt: now(),
      }
      const host = join(barn, playerId, name, dog)
      barn.host = host.seat
      barns.set(code, barn)
      changed(barn)
      return view(barn, playerId)
    },

    join({ code, playerId, name, dog }) {
      const barn = find(code)
      join(barn, playerId, name, dog)
      checkHost(barn)
      changed(barn)
      return view(barn, playerId)
    },

    /**
     * The public rooms anyone can join right now: the ones waiting to start
     * first, then the fullest. Only what a stranger may see: never a player's
     * id, and nothing about a room that's private.
     */
    openRooms() {
      return [...barns.values()]
        .filter((b) => b.options.public && b.phase !== 'closed' && seated(b).length < MAX_PLAYERS)
        .map((b) => ({ b, here: playing(b) }))
        // (one whose host has wandered off isn't going to start)
        .filter(({ b, here }) => here.some((p) => p.seat === b.host))
        .map(({ b, here }) => {
          const host = here.find((p) => p.seat === b.host).name
          return {
            code: b.code,
            host: rudeName(host) ? 'A shepherd' : host,
            players: seated(b).length,
            most: MAX_PLAYERS,
            colors: here.map((p) => p.color),
            cards: b.options.cards,
            timeSeconds: b.options.timeSeconds,
            // the question it's on, or null while it's waiting to start
            card: b.phase === 'lobby' || b.phase === 'end' ? null : b.round + 1,
          }
        })
        .sort((x, y) => (x.card !== null) - (y.card !== null) || y.players - x.players)
        .slice(0, LISTED_ROOMS)
    },

    leave({ code, playerId }) {
      const barn = find(code, { closed: true })
      const p = seatOf(barn, playerId)
      if (!p || barn.phase === 'closed') return { left: true }
      // in the lobby the seat is freed; in a game it's kept for the results
      if (barn.phase === 'lobby') barn.players = barn.players.filter((x) => x !== p)
      else p.left = true
      if (!seated(barn).length) {
        close(barn.code)
        return { left: true }
      }
      // a game needs two: with one sheep left the room ends
      if (barn.phase !== 'lobby' && seated(barn).length < MIN_PLAYERS) {
        barn.closedReason = 'Room ended due to not enough players.'
        setPhase(barn, 'closed', TIMES.closed)
        changed(barn)
        return { left: true }
      }
      checkHost(barn)
      hurry(barn)
      if (barn.phase === 'survive' && barn.survival.seats.every((s) => barn.survival.answers[s] || !playing(barn).some((x) => x.seat === s))) {
        barn.endsAt = Math.min(barn.endsAt, now() + TIMES.allIn)
      }
      changed(barn)
      return { left: true }
    },

    color({ code, playerId, color }) {
      const barn = find(code)
      const p = me(barn, playerId)
      if (!COLORS.includes(color)) throw new BarnError(400, 'Pick one of the colours')
      if (seated(barn).some((x) => x !== p && x.color === color)) throw new BarnError(409, 'Someone already has that colour')
      p.color = color
      changed(barn)
      return view(barn, playerId)
    },

    /** Your dog has a new look (or name). */
    dog({ code, playerId, dog }) {
      const barn = find(code)
      me(barn, playerId).dog = cleanDog(dog)
      changed(barn)
      return view(barn, playerId)
    },

    options({ code, playerId, cards, timeSeconds, packs, wolfChance, public: open }) {
      const barn = find(code)
      hostOnly(barn, playerId)
      if (barn.phase !== 'lobby') throw new BarnError(409, 'The game has already started')
      const o = { ...barn.options }
      if (cards !== undefined) {
        if (!CARD_CHOICES.includes(Number(cards))) throw new BarnError(400, 'Cards can be 3, 4 or 6')
        o.cards = Number(cards)
      }
      if (timeSeconds !== undefined) {
        if (!TIME_CHOICES_S.includes(Number(timeSeconds))) throw new BarnError(400, 'Pick one of the timer lengths')
        o.timeSeconds = Number(timeSeconds)
      }
      if (wolfChance !== undefined) {
        if (!WOLF_CHOICES.includes(Number(wolfChance))) throw new BarnError(400, 'Pick one of the wolf chances')
        o.wolfChance = Number(wolfChance)
      }
      if (packs !== undefined) {
        if (!Array.isArray(packs) || !packs.every((p) => PACK_IDS.includes(p))) throw new BarnError(400, 'Unknown pack')
        o.packs = PACK_IDS.filter((p) => packs.includes(p))
      }
      if (open !== undefined) {
        if (typeof open !== 'boolean') throw new BarnError(400, 'A room is public or private')
        o.public = open
      }
      barn.options = o
      changed(barn)
      return view(barn, playerId)
    },

    async start({ code, playerId }) {
      const barn = find(code)
      hostOnly(barn, playerId)
      if (barn.phase !== 'lobby') throw new BarnError(409, 'The game has already started')
      if (seated(barn).length < MIN_PLAYERS) throw new BarnError(409, `You need at least ${MIN_PLAYERS} players`)
      if (!barn.options.packs.length) throw new BarnError(409, 'Pick at least one pack first')
      if (barn.busy) throw new BarnError(409, 'Starting...')
      barn.busy = true
      try {
        const picked = await pickQuestions({ count: barn.options.cards, packs: barn.options.packs, used: barn.used })
        const questions = picked.map((p, i) => ({ ...p, golden: picked.length > 1 && i === picked.length - 1 }))
        if (!questions.length) throw new BarnError(503, 'No questions in those packs yet. Pick another pack!')
        if (barn.phase !== 'lobby') return view(barn, playerId)
        // the wolf: after each card but the last, the host's chance it comes, and
        // at least once a game whatever the dice say (slots: the cards it can follow)
        const slots = picked.slice(0, -1).map((_, i) => i)
        const sure = slots.length ? pick(slots) : null
        const wolfAt = slots.filter((i) => i === sure || random() * 100 < (barn.options.wolfChance ?? WOLF_DEFAULT))
        const wolfQuestions = wolfAt.length
          ? (await pickQuestions({ count: wolfAt.length, packs: barn.options.packs, used: [...barn.used, ...picked.map((q) => q.promptId)], label: 'stray' }).catch(() => [])).filter(
              (q) => !picked.some((x) => x.promptId === q.promptId),
            )
          : []
        if (barn.phase !== 'lobby') return view(barn, playerId)
        barn.wolfQuestions = wolfQuestions
        // (fewer questions than visits: the guaranteed one keeps its place)
        barn.wolfAt = wolfQuestions.length >= wolfAt.length ? wolfAt : [sure, ...shuffled(wolfAt.filter((i) => i !== sure))].slice(0, wolfQuestions.length).sort((a, b) => a - b)
        barn.survival = null
        barn.taken = []
        barn.rescues = {}
        barn.questions = questions
        barn.used = [...barn.used, ...picked.map((q) => q.promptId), ...wolfQuestions.map((q) => q.promptId)].slice(-200)
        barn.results = []
        for (const p of seated(barn)) p.score = 0
        await openRound(barn, 0)
      } finally {
        barn.busy = false
      }
      changed(barn)
      return view(barn, playerId)
    },

    /**
     * Same replies as the daily: locked, suggest ("Did you mean ...?") or retry.
     * `side`: which side of the card it's for (herd or stray; the one you're on
     * if it doesn't say).
     */
    async answer({ code, playerId, text, side: asked }) {
      const barn = find(code)
      const p = me(barn, playerId)
      if (barn.phase === 'survive') return answerSurvival(barn, p, text)
      if (barn.phase !== 'answer') throw new BarnError(409, "It's not time to answer")
      const { round } = barn
      const side = SIDES.includes(asked) ? asked : sideOf(barn, p.seat)
      const said = barn.answers[side]
      if (said[p.seat]) return { status: 'locked', answer: said[p.seat].name }
      // (their Herd time can be up on their phone a moment before it is here)
      if (side === 'stray' && !barn.answers.herd[p.seat] && now() < sideEnds(barn, p.seat, 'herd')) throw new BarnError(409, 'The Herd side comes first')
      const input = String(text ?? '').slice(0, 80)
      if (!input.trim()) return { status: 'retry', reason: 'empty' }
      if (now() > sideEnds(barn, p.seat, side) + TIMES.grace) return { status: 'locked', timedOut: true }
      const verdict = await judge(barn.questions[round].promptId, input)
      if (barn.phase !== 'answer' || barn.round !== round) return { status: 'locked', timedOut: true }
      if (verdict.status !== 'match') return verdict
      if (said[p.seat]) return { status: 'locked', answer: said[p.seat].name }
      said[p.seat] = { answerId: verdict.answerId, name: verdict.name, input, at: now() }
      hurry(barn)
      changed(barn)
      return { status: 'locked', answer: verdict.name }
    },

    /** A player in danger is typing: the others watch it live. */
    typing({ code, playerId, text }) {
      const barn = find(code)
      const p = me(barn, playerId)
      const sv = barn.survival
      if (barn.phase !== 'survive' || !sv?.seats.includes(p.seat) || sv.answers[p.seat]) return { ok: true }
      const draft = cleanDraft(text)
      if ((sv.drafts ??= {})[p.seat] !== draft) {
        sv.drafts[p.seat] = draft
        changed(barn)
      }
      return { ok: true }
    },

    /** Send your dog to guard `seat`, one of the players in danger (or change your mind). */
    guard({ code, playerId, seat }) {
      const barn = find(code)
      const p = me(barn, playerId)
      const sv = barn.survival
      if (barn.phase !== 'survive' || !sv) throw new BarnError(409, 'The wolf has been and gone')
      if (sv.seats.includes(p.seat)) throw new BarnError(409, "You're in danger yourself!")
      if (!sv.seats.includes(seat)) throw new BarnError(400, "They're not in danger")
      if ((sv.guards ??= {})[p.seat] !== seat) {
        sv.guards[p.seat] = seat
        changed(barn)
      }
      return view(barn, playerId)
    },

    /** The host skips the rest of the reveal or the wolf's visit. */
    async next({ code, playerId }) {
      const barn = find(code)
      hostOnly(barn, playerId)
      if (!['reveal', 'fate'].includes(barn.phase)) throw new BarnError(409, 'Nothing to skip')
      await advance(barn)
      return view(barn, playerId)
    },

    react({ code, playerId, side, key, emoji }) {
      const barn = find(code)
      const p = me(barn, playerId)
      if (barn.phase !== 'reveal') throw new BarnError(409, 'Nothing to react to')
      if (!REACTIONS.includes(emoji)) throw new BarnError(400, 'Like it with a sheep')
      const group = SIDES.includes(side) && barn.results[barn.round][side].groups.find((g) => g.key === key)
      if (!group) throw new BarnError(400, 'No such answer')
      const r = (barn.reactions[`${side}:${key}`] ??= { sheep: [] })
      const liked = !r[emoji].includes(p.seat)
      r[emoji] = liked ? [...r[emoji], p.seat] : r[emoji].filter((s) => s !== p.seat)
      // a like counts toward the answer worldwide (once per player)
      if (liked) addToWorld([{ playerId: p.playerId, promptId: barn.questions[barn.round].promptId, answerId: group.answerId, kind: 'like' }])
      changed(barn)
      return view(barn, playerId)
    },

    /** Play again with the same room: back to the lobby, scores to 0. */
    again({ code, playerId }) {
      const barn = find(code)
      hostOnly(barn, playerId)
      if (barn.phase !== 'end') throw new BarnError(409, 'The game is still going')
      barn.players = seated(barn)
      for (const p of barn.players) p.score = 0
      Object.assign(barn, { game: barn.game + 1, questions: [], results: [], answers: {}, reactions: {}, awards: null, round: 0, survival: null, taken: [], wolfAt: [], wolfQuestions: [] })
      setPhase(barn, 'lobby', null)
      changed(barn)
      return view(barn, playerId)
    },

    /** The barn as this phone sees it, once it has changed from `since` (or after a while anyway). */
    wait({ code, playerId, since }) {
      const barn = find(code, { closed: true })
      const p = seatOf(barn, playerId)
      if (p) {
        const wasAway = isAway(p)
        p.seenAt = now()
        if (wasAway) {
          checkHost(barn)
          changed(barn)
        }
      }
      if (since == null || Number(since) !== barn.version) return { now: view(barn, playerId) }
      let entry
      const promise = new Promise((resolve) => {
        entry = { playerId, done: resolve }
        if (!waiters.has(barn.code)) waiters.set(barn.code, new Set())
        waiters.get(barn.code).add(entry)
      })
      const cancel = () => waiters.get(barn.code)?.delete(entry)
      return { promise, cancel, view: () => view(barn, playerId) }
    },

    /** Runs a few times a second: timed phases, players going away, idle barns. */
    async tick() {
      for (const barn of [...barns.values()]) {
        if (barn.phase === 'closed') {
          if (now() >= barn.endsAt) close(barn.code)
          continue
        }
        if (barn.endsAt != null && now() >= barn.endsAt) await advance(barn)
        // someone went quiet or came back: show it, and hand over the host if needed
        const away = seated(barn).filter(isAway).map((p) => p.seat).join(',')
        if (away !== (barn.awayKey ?? '')) {
          barn.awayKey = away
          checkHost(barn)
          hurry(barn)
          changed(barn)
        } else if (hurry(barn)) changed(barn) // (the last one out ran out of time)
        if (now() - barn.touchedAt > TIMES.idle && !waiters.get(barn.code)?.size) close(barn.code)
      }
    },

    /** Saves the barns that changed since last time. */
    async flush() {
      if (!store) return
      const codes = [...dirty]
      dirty.clear()
      for (const code of codes) {
        const barn = barns.get(code)
        try {
          if (barn) await store.save(code, snapshot(barn))
        } catch (err) {
          console.error('[barn] save', err.message)
        }
      }
    },

    /** Barns saved before a restart. */
    restore(list) {
      for (const state of list) {
        if (!CODE_RE.test(state.code) || barns.has(state.code)) continue
        // the phones are reconnecting: give a phase that was running a moment more
        let barn = { ...state, busy: false, awayKey: undefined }
        // a game from before the sides turned over by themselves can't carry on:
        // the room is still there, back in its lobby
        if (barn.shape !== SHAPE) {
          if (barn.phase === 'closed') continue
          barn = { ...barn, shape: SHAPE, phase: 'lobby', endsAt: null, questions: [], results: [], answers: {}, reactions: {}, awards: null, round: 0, survival: null, taken: [], wolfAt: [], wolfQuestions: [] }
          barn.options = { ...barn.options, cards: barn.options.cards ?? CARDS_DEFAULT }
          barn.players = barn.players.filter((p) => !p.left)
          for (const p of barn.players) p.score = 0
        }
        if (barn.endsAt != null) barn.endsAt = Math.max(barn.endsAt, now() + 3000)
        // (mid-card: the time the server was away isn't anybody's)
        if (barn.phase === 'answer') {
          const lost = Math.max(0, now() - barn.touchedAt)
          barn.openedAt += lost
          barn.endsAt = barn.openedAt + 2 * answerMs(barn) + TIMES.flipLate + TIMES.grace
          for (const side of SIDES) for (const a of Object.values(barn.answers[side])) a.at += lost
        }
        for (const p of barn.players) p.seenAt = now()
        barns.set(barn.code, barn)
      }
    },

    size: () => barns.size,

    /** Who's in a flock right now (not left, not away): for the stats dashboard. */
    live() {
      let rooms = 0
      const players = []
      for (const barn of barns.values()) {
        if (barn.phase === 'closed') continue
        const here = seated(barn).filter((p) => !isAway(p))
        if (here.length) rooms++
        players.push(...here.map((p) => p.playerId))
      }
      return { rooms, players }
    },
    _barns: barns,
  }

  function close(code) {
    barns.delete(code)
    dirty.delete(code)
    store?.remove(code)?.catch?.((err) => console.error('[barn] remove', err.message))
  }

  const snapshot = (barn) => {
    const { busy: _busy, awayKey: _awayKey, ...rest } = barn
    return rest
  }

  return api
}
