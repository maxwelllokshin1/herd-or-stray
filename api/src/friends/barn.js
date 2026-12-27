// Friends mode: a "barn" is a room of 2 to 12 players on their own phones.
//
//   lobby   the host has a 4-letter code; friends join with it and a
//           nickname, then pick a sheep colour. The host picks the cards
//           (3, 4 or 6), the seconds per side, the packs and how often
//           the wolf comes (WOLF_CHOICES).
//
// Every card is one question asked both ways, like the daily: a Herd round,
// then the card turns over for a Stray one. Each side goes slam, answer,
// reveal; the leaderboard comes once both are done. The last card is golden
// (double points).
//
//   slam    the side (Herd or Stray) slams on screen
//   answer  everyone types an answer before the timer runs out (it ends early
//           once everyone has answered)
//   reveal  the answers, grouped: flocks for matching ones, a lone wolf for
//           each answer nobody else gave. Players can like an answer (a
//           sheep), which also counts toward it worldwide.
//   board   the leaderboard
//   survival  between cards, the wolf comes: the host's chance (10% down to
//             2%) after each card but the last, and always at least once:
//     danger    a few players are picked at random. Everyone else can send
//               their sheepdog to guard one of them (now, or while they answer)
//     survive   they get a Stray question. An answer worth 90 or more and
//               they're safe, and get nothing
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
import { crowdOf, judge as judgePoints } from '../daily/scoring.js'
import { cleanDog } from './dog.js'
import { PACKS, PACK_IDS } from './packs.js'

export const CODE_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ' // no O, I or L: they look like 0, 1 and each other
export const CODE_RE = /^[ABCDEFGHJKMNPQRSTUVWXYZ]{4}$/
export const MIN_PLAYERS = 2
export const MAX_PLAYERS = 12
export const CARD_CHOICES = [3, 4, 6]
export const CARDS_DEFAULT = 4
export const TIME_CHOICES_S = [10, 15, 20, 30, 45, 60]
export const COLORS = ['white', 'cream', 'grey', 'charcoal', 'pink', 'sky', 'mint', 'lilac', 'butter', 'peach', 'cocoa', 'berry']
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
  // the first card's sides stay long enough for the rule sticker to play out
  // (RuleSticker.css); after that everyone knows
  slam: (card = 1) => (card === 1 ? 4200 : 2600),
  cooldown: 1000, // the answer box is grayed out this long, so the round is that much longer
  grace: 1500, // slack for a slow phone
  allIn: 900, // once everyone has answered, the reveal comes this soon
  reveal: (groups) => Math.min(20_000, 8000 + 1500 * groups),
  board: 7000,
  danger: 4500, // the wolf howls and names who's in danger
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
 *                                           -> [{ promptId, text }]: prompts to ask both
 *                                              ways (or, with label 'stray', the wolf's)
 *   judge(promptId, text)                   -> { status: 'match', answerId, name } | { status: 'suggest', suggestion }
 *                                              | { status: 'retry', reason, why }
 *   worldCounts(promptId)                   -> { answerId: count }
 *   answerName(answerId)                    -> the answer's name (optional)
 *   tally([{ playerId, promptId, answerId, kind }])
 *                                           -> answers given and liked add to the
 *                                              worldwide counts (kind: answer | like)
 *   store                                   -> { save(code, state), remove(code) } (optional)
 *   blocked                                 -> words a code must not spell
 */
/** A half-typed answer, shown live: one line, kept short. */
const cleanDraft = (text) => String(text ?? '').replace(/\s+/g, ' ').trimStart().slice(0, 40)

export function createBarns({ pickQuestions, judge, worldCounts, answerName = async () => null, tally = async () => {}, store, blocked = [], now = Date.now, random = Math.random }) {
  const barns = new Map()
  const waiters = new Map() // code -> Set of { playerId, done(view) }
  const dirty = new Set()
  const rude = blocked.filter((w) => /^[a-z]{3,4}$/.test(w))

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
    throw new BarnError(503, 'Every flock is full right now. Try again in a minute!')
  }

  function find(code, { closed = false } = {}) {
    const barn = barns.get(String(code ?? '').toUpperCase())
    if (barn?.phase === 'closed' && !closed) throw new BarnError(404, 'That flock ended: not enough players.')
    if (!barn) throw new BarnError(404, "There's no flock with that code. Check the letters?")
    return barn
  }

  const seated = (barn) => barn.players.filter((p) => !p.left)
  const isAway = (p) => now() - p.seenAt > TIMES.away
  const playing = (barn) => seated(barn).filter((p) => !isAway(p))
  const seatOf = (barn, playerId) => barn.players.find((p) => p.playerId === playerId && !p.left)

  function me(barn, playerId) {
    const p = seatOf(barn, playerId)
    if (!p) throw new BarnError(403, "You're not in this flock")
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
    barn.answers = {}
    barn.reactions = {}
    barn.survival = null
    barn.taken = [] // the wolf's sheep come back
    setPhase(barn, 'slam', TIMES.slam(barn.questions[index].card))
  }

  // the other side of this card is still to come
  const flips = (barn) => barn.questions[barn.round + 1]?.card != null && barn.questions[barn.round + 1].card === barn.questions[barn.round]?.card

  function answerMs(barn) {
    return barn.options.timeSeconds * 1000 + TIMES.cooldown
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
    if (barn.phase !== 'answer' || barn.round !== round) return // moved on while waiting
    const answers = {}
    for (const p of seated(barn)) answers[p.seat] = barn.answers[p.seat] ?? null
    const result = scoreRound({ label: q.label, answers, world, times: q.golden ? GOLDEN : 1 })
    result.card = q.card
    result.world = await worldBest(world)
    if (barn.phase !== 'answer' || barn.round !== round) return
    // seats that didn't answer this round: asleep, 0 points
    result.asleep = seated(barn)
      .filter((p) => !barn.answers[p.seat])
      .map((p) => p.seat)
    for (const p of seated(barn)) p.score += result.points[p.seat]?.total ?? 0
    barn.results[round] = result
    // (Stray answers were picked for being rare: they'd blur what most people say)
    if (q.label === 'herd') addToWorld(seated(barn).filter((p) => barn.answers[p.seat]).map((p) => ({ playerId: p.playerId, promptId: q.promptId, answerId: barn.answers[p.seat].answerId, kind: 'answer' })))
    barn.reactions = {}
    setPhase(barn, 'reveal', TIMES.reveal(result.groups.length))
  }

  /**
   * The world's answers to a question: the most popular (and its share, which
   * sets how far off a flock has to be to split away) and the most unique one.
   */
  async function worldBest(world) {
    const counts = Object.entries(world).map(([id, n]) => [id, Number(n)]).filter(([, n]) => n > 0)
    const total = crowdOf(counts.map(([, n]) => n))
    if (!total) return null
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
      openedAt: null,
      result: null,
    }
    setPhase(barn, 'danger', TIMES.danger)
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
    const counts = Object.values(world).map(Number)
    sv.result = sv.seats.map((seat) => {
      const a = sv.answers[seat]
      const p = barn.players.find((x) => x.seat === seat)
      let points = null
      if (a) {
        const n = Number(world[a.answerId] ?? 0)
        // (no worldwide counts to go by: the benefit of the doubt)
        points = counts.some((x) => x > 0) ? judgePoints('stray', n, world[a.answerId] == null ? [...counts, n] : counts).points : SURVIVE_AT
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
    barn.awards = awardsFor(barn.results.filter(Boolean), scores, barn.rescues)
    setPhase(barn, 'end', null)
  }

  /** Moves a barn on to its next phase. */
  async function advance(barn) {
    if (barn.busy) return
    barn.busy = true
    try {
      if (barn.phase === 'slam') {
        barn.openedAt = now()
        setPhase(barn, 'answer', answerMs(barn) + TIMES.grace)
      } else if (barn.phase === 'answer') await reveal(barn)
      else if (barn.phase === 'reveal') {
        // over to the other side; the scores come once the card is done
        if (flips(barn)) await openRound(barn, barn.round + 1)
        else setPhase(barn, 'board', TIMES.board)
      }
      else if (barn.phase === 'board') {
        if (barn.round + 1 >= barn.questions.length) finish(barn)
        else if (wolfAfter(barn, barn.round) && !barn.survival) openSurvival(barn)
        else await openRound(barn, barn.round + 1)
      } else if (barn.phase === 'danger') {
        barn.survival.openedAt = now()
        setPhase(barn, 'survive', answerMs(barn) + TIMES.grace)
      } else if (barn.phase === 'survive') await judgeSurvival(barn)
      else if (barn.phase === 'fate') await openRound(barn, barn.round + 1)
      else return
      changed(barn)
    } finally {
      barn.busy = false
    }
  }

  // ---- what a phone sees ----

  function cardSoFar(barn, card) {
    const out = {}
    barn.questions.forEach((q, i) => {
      if (q.card !== card || !barn.results[i]) return
      // (the round being revealed is in; one not reached yet isn't there)
      for (const [seat, p] of Object.entries(barn.results[i].points)) (out[seat] ??= {})[q.label] = { base: p.base, total: p.total }
    })
    return out
  }

  function view(barn, playerId) {
    const you = seatOf(barn, playerId)
    const q = barn.questions[barn.round]
    const inRound = barn.phase !== 'lobby' && barn.phase !== 'end' && q
    const result = (barn.phase === 'reveal' || barn.phase === 'board') && barn.results[barn.round]
    const reactions = {}
    for (const [key, r] of Object.entries(barn.reactions ?? {})) {
      reactions[key] = {
        sheep: r.sheep?.length ?? 0,
        mine: REACTIONS.filter((e) => you && r[e]?.includes(you.seat)),
      }
    }
    const sv = barn.survival
    const survival =
      sv && ['danger', 'survive', 'fate'].includes(barn.phase)
        ? {
            seats: sv.seats,
            picked: !!you && sv.seats.includes(you.seat),
            prompt: barn.phase === 'danger' ? null : sv.question.text,
            answered: sv.seats.filter((s) => sv.answers[s]),
            // what the players in danger are typing, live, and what they locked in
            drafts: barn.phase === 'survive' ? { ...(sv.drafts ?? {}) } : {},
            said: Object.fromEntries(sv.seats.filter((s) => sv.answers[s]).map((s) => [s, sv.answers[s].name])),
            yours: you ? (sv.answers[you.seat]?.name ?? null) : null,
            ...(barn.phase === 'survive' && {
              limitMs: answerMs(barn),
              remainingMs: Math.max(0, sv.openedAt + answerMs(barn) - now()),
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
        answered: (barn.phase === 'answer' && !!barn.answers[p.seat]) || (barn.phase === 'survive' && !!sv?.answers[p.seat]),
      })),
      round: inRound
        ? {
            number: barn.round + 1,
            of: barn.questions.length,
            card: q.card,
            cards: barn.questions.at(-1).card,
            golden: !!q.golden,
            flips: flips(barn),
            label: q.label,
            // (the other side of a card everyone has just seen is no secret)
            prompt: barn.phase === 'slam' && q.card !== barn.questions[barn.round - 1]?.card ? null : q.text,
            ...(barn.phase === 'answer' && {
              limitMs: answerMs(barn),
              remainingMs: Math.max(0, barn.openedAt + answerMs(barn) - now()),
            }),
            yours: you ? (barn.answers[you.seat]?.name ?? null) : null,
          }
        : null,
      result: result ? { groups: result.groups, points: result.points, asleep: result.asleep ?? [], world: result.world ?? null, reactions } : null,
      // what each side of the card has scored so far, by seat (the board adds them up)
      card: inRound ? cardSoFar(barn, q.card) : null,
      awards: barn.phase === 'end' ? barn.awards : null,
      // every round's answers, to read back at the end
      history:
        barn.phase === 'end'
          ? barn.results.map((r, i) =>
              r
                ? {
                    prompt: barn.questions[i]?.text ?? '',
                    label: barn.questions[i]?.label,
                    card: barn.questions[i]?.card,
                    golden: !!barn.questions[i]?.golden,
                    answers: Object.fromEntries(r.groups.flatMap((g) => g.seats.map((s) => [s, g.name]))),
                  }
                : null,
            ).filter(Boolean)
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
    if (seated(barn).length >= MAX_PLAYERS) throw new BarnError(409, `This flock is full (${MAX_PLAYERS} sheep).`)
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
    if (now() > sv.openedAt + answerMs(barn) + TIMES.grace) return { status: 'locked', timedOut: true }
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
        version: 0,
        game: 1,
        host: null,
        phase: 'lobby',
        endsAt: null,
        options: { cards: CARDS_DEFAULT, timeSeconds: 20, wolfChance: WOLF_DEFAULT, packs: [...PACK_IDS] },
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
      if (barn.phase === 'answer' && playing(barn).every((x) => barn.answers[x.seat])) {
        barn.endsAt = Math.min(barn.endsAt, now() + TIMES.allIn)
      }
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

    options({ code, playerId, cards, timeSeconds, packs, wolfChance }) {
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
      barn.options = o
      changed(barn)
      return view(barn, playerId)
    },

    async start({ code, playerId }) {
      const barn = find(code)
      hostOnly(barn, playerId)
      if (barn.phase !== 'lobby') throw new BarnError(409, 'The game has already started')
      if (seated(barn).length < MIN_PLAYERS) throw new BarnError(409, `You need at least ${MIN_PLAYERS} sheep to play`)
      if (!barn.options.packs.length) throw new BarnError(409, 'Pick at least one pack first')
      if (barn.busy) throw new BarnError(409, 'Starting...')
      barn.busy = true
      try {
        const picked = await pickQuestions({ count: barn.options.cards, packs: barn.options.packs, used: barn.used })
        // each prompt both ways: its Herd side, then its Stray side
        const questions = picked.flatMap((p, i) =>
          ['herd', 'stray'].map((label) => ({ promptId: p.promptId, text: p.text, label, card: i + 1, golden: picked.length > 1 && i === picked.length - 1 })),
        )
        if (!questions.length) throw new BarnError(503, 'No questions in those packs yet. Pick another pack!')
        if (barn.phase !== 'lobby') return view(barn, playerId)
        // the wolf: after each card but the last, the host's chance it comes, and
        // at least once a game whatever the dice say (slots: the cards' Stray rounds)
        const slots = Array.from({ length: Math.max(0, picked.length - 1) }, (_, i) => 2 * i + 1)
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

    /** Same replies as the daily: locked, suggest ("Did you mean ...?") or retry. */
    async answer({ code, playerId, text }) {
      const barn = find(code)
      const p = me(barn, playerId)
      if (barn.phase === 'survive') return answerSurvival(barn, p, text)
      if (barn.phase !== 'answer') throw new BarnError(409, "It's not time to answer")
      const round = barn.round
      if (barn.answers[p.seat]) return { status: 'locked', answer: barn.answers[p.seat].name }
      const input = String(text ?? '').slice(0, 80)
      if (!input.trim()) return { status: 'retry', reason: 'empty' }
      if (now() > barn.openedAt + answerMs(barn) + TIMES.grace) return { status: 'locked', timedOut: true }
      const verdict = await judge(barn.questions[round].promptId, input)
      if (barn.phase !== 'answer' || barn.round !== round) return { status: 'locked', timedOut: true }
      if (verdict.status !== 'match') return verdict
      if (barn.answers[p.seat]) return { status: 'locked', answer: barn.answers[p.seat].name }
      barn.answers[p.seat] = { answerId: verdict.answerId, name: verdict.name, input, at: now() }
      // everyone's in: on to the reveal
      if (playing(barn).every((x) => barn.answers[x.seat])) barn.endsAt = Math.min(barn.endsAt, now() + TIMES.allIn)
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
      if (!['danger', 'survive'].includes(barn.phase) || !sv) throw new BarnError(409, 'The wolf has been and gone')
      if (sv.seats.includes(p.seat)) throw new BarnError(409, "You're in danger yourself!")
      if (!sv.seats.includes(seat)) throw new BarnError(400, "They're not in danger")
      if ((sv.guards ??= {})[p.seat] !== seat) {
        sv.guards[p.seat] = seat
        changed(barn)
      }
      return view(barn, playerId)
    },

    /** The host skips the rest of the reveal, the leaderboard or the wolf's visit. */
    async next({ code, playerId }) {
      const barn = find(code)
      hostOnly(barn, playerId)
      if (!['reveal', 'board', 'fate'].includes(barn.phase)) throw new BarnError(409, 'Nothing to skip')
      await advance(barn)
      return view(barn, playerId)
    },

    react({ code, playerId, key, emoji }) {
      const barn = find(code)
      const p = me(barn, playerId)
      const result = barn.results[barn.round]
      if ((barn.phase !== 'reveal' && barn.phase !== 'board') || !result) throw new BarnError(409, 'Nothing to react to')
      if (!REACTIONS.includes(emoji)) throw new BarnError(400, 'Like it with a sheep')
      const group = result.groups.find((g) => g.key === key)
      if (!group) throw new BarnError(400, 'No such answer')
      const r = (barn.reactions[key] ??= { sheep: [] })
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
          if (barn.phase === 'answer' && playing(barn).length && playing(barn).every((x) => barn.answers[x.seat])) {
            barn.endsAt = Math.min(barn.endsAt, now() + TIMES.allIn)
          }
          changed(barn)
        }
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
        const barn = { ...state, busy: false, awayKey: undefined }
        // (a room from before cards: each of its rounds counts as a card of its own)
        barn.options = { ...barn.options, cards: barn.options.cards ?? CARDS_DEFAULT }
        barn.questions = barn.questions.map((q, i) => ({ ...q, card: q.card ?? i + 1 }))
        for (const r of barn.results) for (const p of Object.values(r?.points ?? {})) p.base ??= Math.min(120, p.total)
        if (barn.endsAt != null) barn.endsAt = Math.max(barn.endsAt, now() + 3000)
        if (barn.phase === 'answer' && barn.openedAt) barn.openedAt = Math.max(barn.openedAt, now() - answerMs(barn) + 3000)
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
