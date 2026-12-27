// "Delete my data" from the privacy notice: removes everything stored under a
// player's ID (their daily plays with their name, answers and wrong guesses,
// their unlimited rounds, friends-mode tallies, where they first came from, and feedback they sent). Answers from finished days that were already
// added into an answer's count stay, as a bare number with nothing tying it
// back to the player.
import { withTx } from '../db.js'

export async function deletePlayer({ playerId }) {
  return withTx(async (c) => {
    // misses and play_answers go with their play (ON DELETE CASCADE)
    const plays = await c.query('DELETE FROM plays WHERE player_id = $1', [playerId])
    // unlimited_questions go with their round
    const rounds = await c.query('DELETE FROM unlimited_rounds WHERE player_id = $1', [playerId])
    // feedback they sent (copies already forwarded to GitHub have no ID or name on them)
    const feedback = await c.query('DELETE FROM feedback WHERE player_id = $1', [playerId])
    // which friends-mode answers and likes they've already added (the counts stay, untied to them)
    await c.query('DELETE FROM barn_tallies WHERE player_id = $1', [playerId])
    // where they first came from (the stats page)
    await c.query('DELETE FROM arrivals WHERE player_id = $1', [playerId])
    return { deleted: true, plays: plays.rowCount, rounds: rounds.rowCount, feedback: feedback.rowCount }
  })
}
