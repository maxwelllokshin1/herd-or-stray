// Cleaning and matching player answers. Pure functions (no database), so the
// same rules run in the game, in the content checker and in the tests.

const ARTICLES = /^(a|an|the|some)\s+/

// Lower case, accents and punctuation removed, single spaces, no leading
// "a"/"an"/"the". Apostrophes are dropped so "Noah's" and "noahs" match.
// Letters that don't come apart into a plain one and an accent (Tromsø, Łódź)
const PLAIN = { ß: 'ss', æ: 'ae', œ: 'oe', ø: 'o', ł: 'l', đ: 'd', ð: 'd', þ: 'th', ı: 'i' }

export function normalize(input) {
  return String(input ?? '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[ßæœøłđðþı]/g, (c) => PLAIN[c])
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

// The plurals that rule gets wrong, for singular()'s last word: "cooky" (from
// "cookies") and "cookie" are the same, and so are "knive" and "knife". Only the
// matcher uses it, as a second try: the bank may list both words.
const irregular = (text) =>
  text.replace(/([a-z0-9]+)$/, (word) => {
    if (word.length > 3 && word.endsWith('ie')) return word.slice(0, -2) + 'y'
    if (/^(kni|li|wi|midwi|housewi)ve$/.test(word)) return word.slice(0, -2) + 'fe'
    if (/(lea|loa|shel|hal|cal|wol|el|scar|thie)ve$/.test(word)) return word.slice(0, -2) + 'f'
    if (word.length > 4 && word.endsWith('men')) return word.slice(0, -3) + 'man'
    return word
  })

/**
 * Builds a matcher for one prompt.
 * spellings: [{ spelling (normalized), answerId, kind: 'name' | 'alias' | 'typo', count }]
 *   (count: how popular the answer is, to pick between several a guess is part of)
 * broad: normalized terms that are too broad
 * rules: how freely this question takes specific answers (kinds.js)
 */
// Matches that fix the player's spelling, narrow a guess down to the listed
// answer it's a kind of ("russian beet" -> Beet), or read it as a listed answer:
// the game asks "Did you mean ...?" before locking these in.
export const SUGGEST_VIA = new Set(['typo', 'general', 'fuzzy', 'ai', 'part'])

export function makeMatcher(spellings, broad = [], { kinds = false, extras = [] } = {}) {
  const ai = new Map() // spellings the old AI referee matched to an answer
  const exact = new Map()
  const alias = new Map()
  const plural = new Map()
  const typo = new Map()
  for (const s of spellings) {
    // misspellings (from the bank, or grouped with a learned answer): "Did you mean ...?"
    if (s.kind === 'typo' || s.kind === 'learned_typo' || s.kind === 'ai') {
      ;(s.kind === 'ai' ? ai : typo).set(s.spelling, s.answerId)
      continue
    }
    // a learned answer's own spelling counts like another name for it
    ;(s.kind === 'name' ? exact : alias).set(s.spelling, s.answerId)
    plural.set(singular(s.spelling), s.answerId)
  }
  for (const [spelling, id] of [...plural]) if (!plural.has(irregular(spelling))) plural.set(irregular(spelling), id)
  // the listed answers without the words that add nothing here ("cherry blossom" -> "cherry")
  const extra = new Set(extras)
  const bare = (text) => {
    const words = text.split(' ')
    while (words.length > 1 && extra.has(words.at(-1))) words.pop()
    return words.join(' ')
  }
  const stripped = new Map()
  if (extra.size)
    for (const [spelling, id] of plural) {
      const b = bare(spelling)
      // (one that could be two answers is neither)
      if (b !== spelling) stripped.set(b, stripped.has(b) && stripped.get(b) !== id ? null : id)
    }
  const broadSet = new Set(broad.flatMap((t) => [t, singular(t)]))

  return (input) => {
    const text = normalize(input)
    if (!text) return { result: 'empty', text }
    // 1. exact, 2. other names, then plurals, 3. known typos
    if (exact.has(text)) return { result: 'match', answerId: exact.get(text), via: 'exact', text }
    if (alias.has(text)) return { result: 'match', answerId: alias.get(text), via: 'alias', text }
    let one = singular(text)
    if (plural.has(one)) return { result: 'match', answerId: plural.get(one), via: 'plural', text }
    one = irregular(one)
    if (plural.has(one)) return { result: 'match', answerId: plural.get(one), via: 'plural', text }
    if (extra.size && !broadSet.has(text) && !broadSet.has(one)) {
      const b = bare(one)
      const id = plural.get(b) ?? stripped.get(b)
      // "rose petals" is a rose; "black", for "black bean", is only a good guess
      if (id != null && !broadSet.has(b)) return { result: 'match', answerId: id, via: b === one ? 'general' : 'extra', text }
    }
    // the question's own word on the end adds nothing ("mango milkshake" for a milkshake flavor)
    const words = one.split(' ')
    while (words.length > 1 && broadSet.has(words.at(-1))) words.pop()
    const short = words.join(' ')
    if (short !== one && !broadSet.has(short)) {
      const id = plural.get(short) ?? plural.get(singular(short))
      if (id != null) return { result: 'match', answerId: id, via: 'extra', text }
    }
    if (typo.has(text)) return { result: 'match', answerId: typo.get(text), via: 'typo', text }
    if (ai.has(text)) return { result: 'match', answerId: ai.get(text), via: 'ai', text }
    if (broadSet.has(text) || broadSet.has(one)) return { result: 'too_broad', text }
    // 4. a kind of a listed answer counts as that answer ("monarch butterfly")
    //    (where that's always true, it's locked in: see kinds.js)
    const b = bare(one)
    const kind = kindOf(one, plural) ?? (kinds && b !== one ? kindOf(b, plural) : null)
    if (kind != null) {
      // ("praire dog" is a misspelled prairie dog before it's a kind of dog)
      const whole = closest(one, plural)
      if (whole != null && whole !== kind) return { result: 'match', answerId: whole, via: 'fuzzy', text }
      return { result: 'match', answerId: kind, via: kinds ? 'kind' : 'general', text }
    }
    if (kinds) {
      // "manager at CVS", "teacher for kids"
      const head = singular(text.split(/ (?:at|for|in|with|from|who|that) /)[0])
      const id = head === one ? null : (plural.get(head) ?? kindOf(head, plural))
      if (id != null) return { result: 'match', answerId: id, via: 'kind', text }
    }
    // 5. a slip of the keyboard on a longer word ("spagetti", "brocolli"),
    //    also inside a longer guess ("monarch buterfly")
    const near = closest(one, plural) ?? closestTail(one, plural)
    if (near) return { result: 'match', answerId: near, via: 'fuzzy', text }
    // 6. spelled the way it sounds, or run together ("zues", "vango", "bobafet")
    const alike = soundsLike(text, plural) ?? soundsLike(one, plural)
    if (alike) return { result: 'match', answerId: alike, via: 'fuzzy', text }
    // 7. only part of a listed answer ("lebron", "infinity war", "empire state")
    const whole = partOf(text, spellings)
    if (whole != null) return { result: 'match', answerId: whole, via: 'part', text }
    return { result: 'not_listed', text }
  }
}

// Two-word names whose last word is a different thing: a hot dog is no dog.
const NOT_A_KIND = new Set(
  `hot dog|corn dog|prairie dog|sea dog|sea lion|mountain lion|ant lion|sea horse|sea cow|guinea pig|sea cucumber|sea urchin
  |sea star|star fish|jelly fish|cat fish|lady bug|butter fly|dragon fly|fire fly|fruit fly|pine apple|egg plant|root beer
  |ginger ale|cotton candy|egg roll|spring roll|hot pocket|french toast|water bear|koala bear|moon pie|sweet bread|ice berg
  |horse radish|honey dew|water melon|grape fruit|star fruit|passion fruit|dragon fruit|bread fruit|jack fruit
  |kiwi fruit|monkey bread|chicken nugget|chicken finger|buffalo wing|flying fox|musk rat|bear cat|sea spider|sea pig|sea snail|horse fish|cat bird|prickly pear|love apple|rose wood|sea weed|sea shell|sea monkey|polar express|toy story|taylor swift`
    .split('|')
    .map((t) => t.trim()),
)
// Words that make something not the real thing ("toy car", "gummy bear").
const NOT_REAL = new Set(['toy', 'fake', 'stuffed', 'plastic', 'rubber', 'gummy', 'teddy', 'cartoon', 'robot', 'lego'])

// The listed answer a guess is a kind of, judged by its last words:
// "monarch butterfly" -> Butterfly, "golden retriever" -> (alias "retriever") Dog.
// The longest listed ending wins, so "mint chocolate chip" finds "chocolate chip".
function kindOf(text, spellings) {
  const words = text.split(' ')
  for (let i = 1; i < words.length; i++) {
    const tail = words.slice(i).join(' ')
    if (!spellings.has(tail)) continue
    if (words.slice(0, i).some((w) => NOT_REAL.has(w))) return null
    if (NOT_A_KIND.has(`${words[i - 1]} ${tail}`)) return null
    return spellings.get(tail)
  }
  return null
}

// A near-miss on the last word of a longer guess ("monarch buterfly").
function closestTail(text, spellings) {
  const words = text.split(' ')
  if (words.length < 2 || NOT_REAL.has(words[0])) return null
  return closest(words.at(-1), spellings)
}

// How many letters can be off: none for short words, where one letter turns
// "beans" into "jeans", one from 6 letters, two from 10.
export function slack(text) {
  return text.length >= 10 ? 2 : text.length >= 6 ? 1 : 0
}

/** Edit distance with swapped neighbours counted as one edit. */
export function distance(a, b, max = Infinity) {
  if (Math.abs(a.length - b.length) > max) return max + 1
  let prev2 = null
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const row = [i]
    let best = i
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      let d = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + cost)
      if (prev2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d = Math.min(d, prev2[j - 2] + 1)
      row.push(d)
      best = Math.min(best, d)
    }
    if (best > max) return max + 1
    prev2 = prev
    prev = row
  }
  return prev[b.length]
}

/**
 * Roughly how a word sounds: spelling habits evened out, doubled letters and
 * every vowel but a first one dropped ("weasley" and "weasly" are both "wsl").
 */
export function soundOf(text) {
  const s = text
    .replace(/ /g, '')
    .replace(/^(kn|gn|pn)/, 'n')
    .replace(/^wr/, 'r')
    .replace(/^ps/, 's')
    .replace(/ph/g, 'f')
    .replace(/gh/g, '')
    .replace(/sch|ch(?=[lr])/g, 'k')
    .replace(/tch|ch/g, 'C')
    .replace(/sh/g, 'S')
    .replace(/c(?=[eiy])/g, 's')
    .replace(/ck|[cq]/g, 'k')
    .replace(/x/g, 'ks')
    .replace(/z/g, 's')
    .replace(/dg/g, 'j')
    .replace(/(?<=.)h/g, '')
    .replace(/w(?=[aeiou]*$)/g, '')
  return (s.replace(/^[aeiouy]+/, 'a').replace(/(?<=.)[aeiouy]+/g, '.') + '.')
    .replace(/(\w)\1+/g, '$1')
    .replace(/\./g, '')
    .replace(/(..)s$/, '$1') // (the list is kept in the singular)
}

// Little words that say nothing about which answer is meant.
const SMALL = new Set(['and', 'the', 'of', 'in', 'on', 'for', 'with', 'from', 'to', 'at', 'by', 'or', 'new', 'old', 'big', 'little', 'red', 'blue', 'green', 'black', 'white'])

// The listed answer that has the guess in it as whole words, starting at its
// first or ending at its last: the most popular one when there are several (and
// none, if two are as popular as each other). Only ever asked about.
function partOf(text, spellings) {
  if (text.length < 4 || SMALL.has(text)) return null
  let best = null
  let tied = false
  for (const s of spellings) {
    if (s.kind !== 'name' && s.kind !== 'alias' && s.kind !== 'learned') continue
    if (!s.spelling.startsWith(`${text} `) && !s.spelling.endsWith(` ${text}`)) continue
    if (best?.answerId === s.answerId) continue
    const by = (s.count ?? 1) - (best?.count ?? 0)
    if (by > 0) {
      best = { answerId: s.answerId, count: s.count ?? 1 }
      tied = false
    } else if (by === 0) tied = true
  }
  return tied ? null : (best?.answerId ?? null)
}

// The one answer that sounds the same as the guess (and isn't spelled wildly
// differently), or that it is but for spaces and a slip or two. Only asked about,
// never locked in: see SUGGEST_VIA.
function soundsLike(text, spellings) {
  const squashed = text.replace(/ /g, '')
  if (squashed.length < 4) return null
  const sound = soundOf(squashed)
  let best = Infinity
  let found = new Set()
  for (const [spelling, id] of spellings) {
    const other = spelling.replace(/ /g, '')
    if (other.length < 4) continue
    const long = Math.max(squashed.length, other.length)
    const same = sound.length > 1 && soundOf(other) === sound
    const max = same ? Math.floor(long * 0.45) : squashed[0] === other[0] ? slack(squashed) : -1
    if (max < 0) continue
    const d = distance(squashed, other, max)
    if (d > max) continue
    if (d < best) {
      best = d
      found = new Set([id])
    } else if (d === best) found.add(id)
  }
  return found.size === 1 ? [...found][0] : null
}

// The one answer a guess is a near-miss of, or null when none (or several) are.
function closest(text, spellings) {
  const max = slack(text)
  if (!max) return null
  let best = max + 1
  let found = new Set()
  for (const [spelling, id] of spellings) {
    if (spelling[0] !== text[0]) continue // typos rarely hit the first letter
    const d = distance(text, spelling, max)
    if (d < best) {
      best = d
      found = new Set([id])
    } else if (d === best) found.add(id)
  }
  return best <= max && found.size === 1 ? [...found][0] : null
}
