// Cleaning and matching player answers. Pure functions (no database), so the
// same rules run in the game, in the content checker and in the tests.

const ARTICLES = /^(a|an|the|some)\s+/

// Lower case, accents and punctuation removed, single spaces, no leading
// "a"/"an"/"the". Apostrophes are dropped so "Noah's" and "noahs" match.
export function normalize(input) {
  return String(input ?? '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(ARTICLES, '')
}

// Rough singular of the last word ("french fries" -> "french fry"). Both the
// guess and the list go through it, so it only has to be consistent.
export function singular(text) {
  return text.replace(/([a-z0-9]+)$/, (word) => {
    if (word.length > 4 && word.endsWith('ies')) return word.slice(0, -3) + 'y'
    if (/(ches|shes|sses|xes|zes|oes)$/.test(word)) return word.slice(0, -2)
    if (word.length > 3 && word.endsWith('s') && !/(ss|us|is)$/.test(word)) return word.slice(0, -1)
    return word
  })
}

/**
 * Builds a matcher for one prompt.
 * spellings: [{ spelling (normalized), answerId, kind: 'name' | 'alias' | 'typo' }]
 * broad: normalized terms that are too broad
 */
export function makeMatcher(spellings, broad = []) {
  const exact = new Map()
  const alias = new Map()
  const plural = new Map()
  const typo = new Map()
  for (const s of spellings) {
    if (s.kind === 'typo') {
      typo.set(s.spelling, s.answerId)
      continue
    }
    ;(s.kind === 'name' ? exact : alias).set(s.spelling, s.answerId)
    plural.set(singular(s.spelling), s.answerId)
  }
  const broadSet = new Set(broad.flatMap((t) => [t, singular(t)]))

  return (input) => {
    const text = normalize(input)
    if (!text) return { result: 'empty', text }
    // 1. exact, 2. other names, then plurals, 3. known typos
    if (exact.has(text)) return { result: 'match', answerId: exact.get(text), via: 'exact', text }
    if (alias.has(text)) return { result: 'match', answerId: alias.get(text), via: 'alias', text }
    const one = singular(text)
    if (plural.has(one)) return { result: 'match', answerId: plural.get(one), via: 'plural', text }
    if (typo.has(text)) return { result: 'match', answerId: typo.get(text), via: 'typo', text }
    if (broadSet.has(text) || broadSet.has(one)) return { result: 'too_broad', text }
    return { result: 'not_listed', text }
  }
}
