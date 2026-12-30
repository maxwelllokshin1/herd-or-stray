// Small helpers shared by the Discord messages (report.js, updates.js).
import { unlearnCommand } from '../daily/learn.js'

// player-typed text can't format the message
export const plain = (s) => String(s).replace(/([\\*_~`|>#[\]()])/g, '\\$1')
export const n = (x) => Number(x).toLocaleString('en-US')
export const plural = (count, word) => `${n(count)} ${word}${count === 1 ? '' : 's'}`
export const dayLabel = (day) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })

const SHOW_LEARNED = 15

/** "1. Question: … | Answer: … | 5 players | unlearn = `…`", for each learned answer. */
export function learnedLines(learned) {
  const lines = learned
    .slice(0, SHOW_LEARNED)
    .map(
      (a, i) =>
        `${i + 1}. Question: ${plain(a.text)} | Answer: ${plain(a.name)} | ${a.players ? `${a.players} players` : 'on Wikidata, or added by you'} | unlearn = \`${unlearnCommand(a.prompt_id, a.name)}\``,
    )
  if (learned.length > SHOW_LEARNED) lines.push(`…and ${learned.length - SHOW_LEARNED} more: \`./deploy/daily.sh learned\``)
  return lines
}
