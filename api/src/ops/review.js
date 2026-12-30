// Refused guesses, for you to go through on the stats page (dashboard.js).
//
// Every guess the game turned down as not on the list is in `misses`. This
// groups them (near-misses together, like learn.js), leaves out the ones that
// have been answered since, and lets you decide on each:
//
//   add   it's a new answer. Stored like a learned one (source 'learned', but
//         with no learned_players: that's how the two are told apart), so
//         loading prompts.json keeps it and `unlearn` removes it. Its starting
//         count is how often it was refused.
//   same  it's another name for an answer on the list
//   no    it doesn't count: goes in `unlearned`, so it isn't listed again and
//         learn.js never adds it either
//
// Each can be undone. Who typed a guess is never shown.
import { pool, withTx } from '../db.js'
import { readRetired } from '../daily/content.js'
import { clusterGuesses, displayName, readLearnBlocked, rude } from '../daily/learn.js'
import { matcherFor } from '../daily/guess.js'
import { SUGGEST_VIA, normalize, singular } from '../daily/text.js'

export const REVIEW = {
  days: 90, // older guesses drop off the list
  scan: 300, // the most refused spellings looked at in one go
  show: 40, // rows sent to the page
  maxName: 60,
}

/** A decision that can't be carried out; the message is shown on the page. */
export class ReviewError extends Error {
  constructor(message, status = 400) {
    super(message)
    this.status = status
  }
}

// refused guesses still waiting, one row per spelling. One daily player trying
// the same thing twice counts once.
const WAITING = `
  SELECT m.prompt_id, m.normalized, max(m.input) AS input, count(DISTINCT coalesce('p' || m.play_id, 'm' || m.id))::int AS times
  FROM misses m
  WHERE m.reason = 'not_listed' AND NOT m.reviewed AND m.created_at > now() - make_interval(days => $1)
    AND EXISTS (SELECT 1 FROM prompts p WHERE p.id = m.prompt_id) AND m.prompt_id <> ALL($2)
    AND NOT EXISTS (SELECT 1 FROM unlearned u WHERE u.prompt_id = m.prompt_id AND u.spelling = m.normalized)
  GROUP BY 1, 2`

/**
 * One question's refused guesses, grouped. Pure, so it's unit tested.
 * rows: [{ normalized, input, times }] -> [{ name, times, spellings }], most refused first
 */
export function groupRefused(rows) {
  const times = new Map(rows.map((r) => [r.normalized, r.times]))
  const texts = new Map() // key -> the spellings that share it ("scone", "scones")
  const guesses = rows.flatMap((r) => {
    const key = singular(r.normalized)
    texts.set(key, [...(texts.get(key) ?? []), r.normalized])
    // clusterGuesses counts players: here, each refusal
    return Array.from({ length: r.times }, (_, i) => ({ key, raw: r.input, player: `${r.normalized}|${i}` }))
  })
  return clusterGuesses(guesses)
    .map((c) => {
      const spellings = [...c.keys.keys()].flatMap((k) => texts.get(k))
      return { name: displayName(c), times: spellings.reduce((t, s) => t + times.get(s), 0), spellings }
    })
    .sort((a, b) => b.times - a.times)
}

/** { items: [{ prompt, question, name, times, spellings, checked }], more }. checked: Wikidata was asked, and didn't vouch for it. */
export async function listRefused() {
  const { rows } = await pool.query(`${WAITING} ORDER BY times DESC, m.prompt_id, m.normalized LIMIT $3`, [REVIEW.days, [...(await readRetired())], REVIEW.scan + 1])
  const more = rows.length > REVIEW.scan
  const blocked = await readLearnBlocked()
  const byPrompt = Map.groupBy(rows.slice(0, REVIEW.scan), (r) => r.prompt_id)
  const { rows: prompts } = await pool.query('SELECT id, text FROM prompts WHERE id = ANY($1)', [[...byPrompt.keys()]])
  const { rows: said } = await pool.query(`SELECT prompt_id, normalized FROM judgements WHERE verdict = 'invalid' AND prompt_id = ANY($1)`, [[...byPrompt.keys()]])
  const turnedDown = new Set(said.map((r) => `${r.prompt_id}|${r.normalized}`))
  const items = []
  const settled = [] // on the list by now, or rude: not worth looking at again
  for (const { id, text } of prompts) {
    const match = await matcherFor(pool, id)
    const open = byPrompt.get(id).filter((r) => {
      const keep = match(r.normalized).result === 'not_listed' && !rude(r.normalized, blocked)
      if (!keep) settled.push([id, r.normalized])
      return keep
    })
    for (const g of groupRefused(open)) items.push({ prompt: id, question: text, ...g, checked: g.spellings.some((s) => turnedDown.has(`${id}|${singular(s)}`)) })
  }
  if (settled.length) {
    await pool.query(
      `UPDATE misses m SET reviewed = true FROM unnest($1::text[], $2::text[]) AS t(prompt_id, normalized)
       WHERE m.prompt_id = t.prompt_id AND m.normalized = t.normalized AND NOT m.reviewed`,
      [settled.map((s) => s[0]), settled.map((s) => s[1])],
    )
  }
  // the ones Wikidata already turned down are likely wrong: they wait at the end
  items.sort((a, b) => a.checked - b.checked || b.times - a.times || a.question.localeCompare(b.question))
  return { items: items.slice(0, REVIEW.show), more: more || items.length > REVIEW.show }
}

/** Answers on a question's list that contain `text`, for "same as". */
export async function findAnswers(promptId, text) {
  const q = normalize(text)
  if (!q) return []
  const { rows } = await pool.query(
    `SELECT a.name FROM answers a JOIN answer_spellings s ON s.answer_id = a.id
     WHERE a.prompt_id = $1 AND s.prompt_id = $1 AND s.kind IN ('name', 'alias', 'learned') AND strpos(s.spelling, $2) > 0
     GROUP BY a.id ORDER BY bool_or(s.spelling = $2) DESC, bool_or(starts_with(s.spelling, $2)) DESC, a.count DESC, a.name LIMIT 12`,
    [String(promptId), q],
  )
  return rows.map((r) => r.name)
}

// the page sends back a row of the list: check it's still what it says
function readSpellings(list) {
  const ok = Array.isArray(list) && list.length > 0 && list.length <= REVIEW.scan && list.every((s) => typeof s === 'string' && s && normalize(s) === s)
  if (!ok) throw new ReviewError('Bad request')
  return [...new Set(list)]
}

const addSpelling = (c, promptId, spelling, answerId, kind) =>
  c.query(
    `INSERT INTO answer_spellings (prompt_id, spelling, answer_id, kind) VALUES ($1, $2, $3, $4)
     ON CONFLICT (prompt_id, spelling) DO NOTHING`,
    [promptId, spelling, answerId, kind],
  )

/**
 * Carries out one decision. Returns { did, message, undo }: `undo` is what to
 * send to undoReview() to take it back.
 */
export async function review({ prompt, action, spellings, name }) {
  const texts = readSpellings(spellings)
  if (!['add', 'same', 'no'].includes(action) || typeof prompt !== 'string') throw new ReviewError('Bad request')
  const blocked = await readLearnBlocked()
  return withTx(async (c) => {
    // one decision at a time on a question
    const { rows: found } = await c.query('SELECT id FROM prompts WHERE id = $1 FOR UPDATE', [prompt])
    if (!found[0]) throw new ReviewError('That question is gone', 404)

    if (action === 'no') {
      await c.query(
        `INSERT INTO unlearned (prompt_id, spelling) SELECT $1, unnest($2::text[]) ON CONFLICT DO NOTHING`,
        [prompt, [...new Set(texts.flatMap((t) => [t, singular(t)]))]],
      )
      return { did: 'no', message: "Won't count", undo: { did: 'no', prompt, spellings: texts } }
    }

    const wanted = String(name ?? '').replace(/\s+/g, ' ').trim()
    const key = normalize(wanted)
    if (!key || wanted.length > REVIEW.maxName) throw new ReviewError(`Type an answer (up to ${REVIEW.maxName} letters)`)
    if (rude(key, blocked)) throw new ReviewError('That has a blocked word in it')
    const m = (await matcherFor(c, prompt))(wanted)
    const listed = m.result === 'match' && !SUGGEST_VIA.has(m.via) ? m.answerId : null
    if (action === 'same' && !listed) throw new ReviewError(`"${wanted}" isn't on this question's list`, 404)

    let answer
    if (listed) {
      // "add" under a name that's already there is another name for it
      answer = (await c.query('SELECT id, name FROM answers WHERE id = $1', [listed])).rows[0]
    } else {
      const { rows: refused } = await c.query(
        `SELECT coalesce(sum(times), 0)::int AS times FROM (${WAITING}) w WHERE prompt_id = $3 AND normalized = ANY($4)`,
        [REVIEW.days, [], prompt, texts],
      )
      const { rows } = await c.query(
        `INSERT INTO answers (prompt_id, name, count, source, learned_at) VALUES ($1, $2, $3, 'learned', now())
         ON CONFLICT (prompt_id, name) DO NOTHING RETURNING id, name`,
        [prompt, wanted, Math.max(1, refused[0].times)],
      )
      if (!rows[0]) throw new ReviewError(`"${wanted}" is already on the list`, 409)
      answer = rows[0]
      await addSpelling(c, prompt, key, answer.id, 'learned')
    }
    // the way most people typed it counts as it is; the rest get "Did you mean ...?"
    const added = []
    for (const [i, t] of texts.entries()) {
      const kind = i === 0 && (listed || singular(t) === singular(key)) ? 'learned' : 'learned_typo'
      if ((await addSpelling(c, prompt, t, answer.id, kind)).rowCount) added.push(t)
    }
    await c.query('DELETE FROM unlearned WHERE prompt_id = $1 AND spelling = ANY($2)', [prompt, [...new Set([key, singular(key), ...texts])]])
    return {
      did: listed ? 'same' : 'add',
      message: listed ? `Counts as "${answer.name}"` : `Added "${answer.name}"`,
      undo: { did: listed ? 'same' : 'add', prompt, answerId: answer.id, spellings: listed ? added : texts },
    }
  })
}

/** Takes a decision back: the guess is on the list of refused ones again. */
export async function undoReview({ did, prompt, answerId, spellings }) {
  const texts = did === 'same' && Array.isArray(spellings) && !spellings.length ? [] : readSpellings(spellings)
  if (typeof prompt !== 'string') throw new ReviewError('Bad request')
  if (did !== 'no' && !Number.isInteger(answerId)) throw new ReviewError('Bad request')
  return withTx(async (c) => {
    if (did === 'no') {
      await c.query('DELETE FROM unlearned WHERE prompt_id = $1 AND spelling = ANY($2)', [prompt, texts.flatMap((t) => [t, singular(t)])])
    } else if (did === 'same') {
      await c.query(
        `DELETE FROM answer_spellings WHERE prompt_id = $1 AND answer_id = $2 AND spelling = ANY($3) AND kind IN ('learned', 'learned_typo')`,
        [prompt, answerId, texts],
      )
    } else if (did === 'add') {
      const own = `id = $1 AND prompt_id = $2 AND source = 'learned' AND learned_players IS NULL`
      const { rows } = await c.query(`SELECT id FROM answers WHERE ${own} FOR UPDATE`, [answerId, prompt])
      if (!rows[0]) throw new ReviewError("That answer can't be taken back here", 409)
      // whoever locked it in meanwhile keeps their points
      await c.query('UPDATE play_answers SET answer_id = NULL WHERE answer_id = $1', [answerId])
      await c.query('UPDATE unlimited_questions SET answer_id = NULL WHERE answer_id = $1', [answerId])
      await c.query('DELETE FROM answers WHERE id = $1', [answerId])
    } else throw new ReviewError('Bad request')
    await c.query('UPDATE misses SET reviewed = false WHERE prompt_id = $1 AND normalized = ANY($2)', [prompt, texts])
    return { undone: true }
  })
}
