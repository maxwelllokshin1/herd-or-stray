#!/usr/bin/env python3
"""Builds new question files for Herd or Stray from the authored source lists.

    python3 api/scripts/build_prompts.py

Reads   api/content/source/*.txt   (the hand-written question lists, format below)
Writes  api/content/incoming/prompts-001.json, prompts-002.json, ... (200 questions each)
        api/content/incoming/REPORT.md

Source format
-------------
    # a comment
    %herd easy                      sets label and level for the questions below
    toast | Name something you put on toast. | food, spread, topping
      Butter =butta ~buter; Peanut butter =pb =peanutbutter ~penut butter; Honey

A question is a header line (id | text | broad words) followed by one or more
indented lines of answers separated by ";". Answers are listed most popular
first. After the name: "=x" adds an alias, "~x" a typo, ":12" sets the count
by hand. Without a count, one is estimated from the answer's rank: herd
questions get a steep curve (a clear favorite), stray ones a flat, long tail.

Cleaning follows the game's own rules (normalize/singular are ported from
api/src/daily/text.js): duplicate answers are merged (counts added, the other
spelling kept as an alias), aliases and typos that would point to two answers
are dropped, typos that are real dictionary words are dropped, and broad words
that are also accepted answers are dropped. Every change is logged in the report.
"""
import json
import re
import subprocess
import sys
import unicodedata
import zlib
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CONTENT = ROOT / 'api' / 'content'
SOURCE = CONTENT / 'source'
OUT = CONTENT / 'incoming'
PER_FILE = 200
MIN_ANSWERS, MAX_ANSWERS = 8, 60
MAX_TYPOS = 3
LEVELS = ('easy', 'medium', 'hard')
LABELS = ('herd', 'stray')
DICT = Path('/usr/share/dict/words')

# ---------------------------------------------------------------- game rules
ARTICLES = re.compile(r'^(a|an|the|some)\s+')


PLAIN = str.maketrans({'ß': 'ss', 'æ': 'ae', 'œ': 'oe', 'ø': 'o', 'ł': 'l', 'đ': 'd', 'ð': 'd', 'þ': 'th', 'ı': 'i'})


def normalize(text):
    """Same as normalize() in api/src/daily/text.js."""
    t = unicodedata.normalize('NFKD', str(text or ''))
    t = re.sub('[̀-ͯ]', '', t).lower()
    t = t.translate(PLAIN).replace('&', ' and ')
    t = re.sub("['’`]", '', t)
    t = re.sub(r'[^a-z0-9]+', ' ', t).strip()
    return ARTICLES.sub('', t, count=1)


def singular(text):
    """Same as singular() in api/src/daily/text.js."""
    def one(m):
        w = m.group(0)
        if len(w) > 4 and w.endswith('ies'):
            return w[:-3] + 'y'
        if re.search(r'(ches|shes|sses|xes|zes|oes)$', w):
            return w[:-2]
        if len(w) > 3 and w.endswith('s') and not re.search(r'(ss|us|is)$', w):
            return w[:-1]
        return w
    return re.sub(r'[a-z0-9]+$', one, text, count=1)


def spellings_of(p):
    out = []
    for a in p['answers']:
        out.append((normalize(a['name']), a['name'], 'name'))
        out += [(normalize(s), a['name'], 'alias') for s in a.get('aliases', [])]
        out += [(normalize(s), a['name'], 'typo') for s in a.get('typos', [])]
    return out


def collisions(p):
    """The game's own collision rule (checkPrompt in content.js)."""
    seen, problems = {}, []
    for s, name, kind in spellings_of(p):
        if not s:
            problems.append(f'"{name}" has an empty spelling')
            continue
        for key in ([s] if kind == 'typo' else [s, singular(s)]):
            other = seen.get(key)
            if other and other != name:
                problems.append(f'"{key}" points to both "{other}" and "{name}"')
            seen[key] = name
    return seen, problems


# ---------------------------------------------------------------- parsing
def parse_answer(raw):
    raw = raw.strip()
    count = re.search(r'\s*:(\d+)$', raw)  # only a trailing ":12" is a count ("Mission: Impossible" is a name)
    if count:
        raw = raw[:count.start()]
    parts = re.split(r'\s*([=~^])\s*', raw)
    a = {'name': parts[0].strip(), 'aliases': [], 'typos': [], 'surnames': [], 'count': int(count.group(1)) if count else None}
    for mark, val in zip(parts[1::2], parts[2::2]):
        val = val.strip()
        if val:
            a[{'=': 'aliases', '~': 'typos', '^': 'surnames'}[mark]].append(val)
    return a


def read_sources():
    prompts, errors = [], []
    for f in sorted(SOURCE.glob('*.txt')):
        label = level = None
        cur = None
        for n, line in enumerate(f.read_text('utf8').splitlines(), 1):
            if not line.strip() or line.lstrip().startswith('#'):
                continue
            where = f'{f.name}:{n}'
            if line.startswith('%'):
                label, level = line[1:].split()
                continue
            if not line[0].isspace():
                bits = [b.strip() for b in line.split('|')]
                if len(bits) != 3:
                    errors.append(f'{where}: header needs "id | text | broad"')
                    cur = None
                    continue
                cur = {'id': bits[0], 'label': label, 'level': level, 'text': bits[1],
                       'broad': [b.strip() for b in bits[2].split(',') if b.strip()],
                       'raw': [], 'src': where}
                prompts.append(cur)
            elif cur is not None:
                cur['raw'] += [parse_answer(x) for x in line.split(';') if x.strip()]
            else:
                errors.append(f'{where}: answers with no question above them')
    return prompts, errors


# ---------------------------------------------------------------- cleaning
def estimate_counts(p):
    """Counts from rank: herd = steep (clear favorite), stray = flat long tail."""
    seed = zlib.crc32(p['id'].encode())
    if p['label'] == 'herd':
        top, ratio = 30 + seed % 21, 0.6 + (seed >> 8) % 8 / 100  # top 30-50
    else:
        top, ratio = 14 + seed % 11, 0.86 + (seed >> 8) % 5 / 100  # top 14-24
    for i, a in enumerate(p['raw']):
        if a['count'] is None:
            a['count'] = max(1, round(top * ratio ** i))


def sentence_case(name):
    name = re.sub(r'\s+', ' ', name).strip()
    if name.isupper() and len(name) > 4:
        name = name.lower()
    return name[:1].upper() + name[1:]


def clean_text(text):
    text = re.sub(r'\s+', ' ', text).strip()
    text = text[:1].upper() + text[1:]
    if not text.endswith(('.', '?', '."')):
        text += '.'
    return text


def clean(p, words, notes):
    log = lambda msg: notes[p['id']].append(msg)
    estimate_counts(p)

    # 1. merge duplicates: an answer whose name (or plural) is an earlier
    #    answer's name or alias is the same answer
    kept, owner = [], {}
    for a in p['raw']:
        a['name'] = sentence_case(a['name'])
        key = normalize(a['name'])
        hit = owner.get(key) or owner.get(singular(key))
        if hit:
            log(f'merged "{a["name"]}" into "{hit["name"]}"')
            hit['count'] += a['count']
            hit['aliases'] += [a['name'], *a['aliases']]
            hit['typos'] += a['typos']
            for s in [a['name'], *a['aliases']]:
                owner.setdefault(normalize(s), hit)
                owner.setdefault(singular(normalize(s)), hit)
            continue
        kept.append(a)
        for s in [a['name'], *a['aliases']]:
            owner.setdefault(normalize(s), a)
            owner.setdefault(singular(normalize(s)), a)
    kept.sort(key=lambda a: -a['count'])

    # 2. aliases, then typos: drop any that point to another answer, repeat
    #    their own answer, or (typos) are real words
    seen = {}
    for a in kept:
        n = normalize(a['name'])
        for key in (n, singular(n)):
            seen.setdefault(key, a['name'])
    for a in kept:
        mine = {normalize(a['name']), singular(normalize(a['name']))}
        aliases = []
        for s in a['aliases']:
            k = normalize(s)
            if not k or k in mine or singular(k) in mine:
                continue  # case/plural/article variant: the game handles it
            other = seen.get(k) or seen.get(singular(k))
            if other and other != a['name']:
                log(f'dropped alias "{s}" of "{a["name"]}" (also "{other}")')
                continue
            seen.setdefault(k, a['name'])
            seen.setdefault(singular(k), a['name'])
            mine |= {k, singular(k)}
            aliases.append(s)
        a['aliases'] = aliases
    for a in kept:
        typos = []
        for s in a['typos']:
            k = normalize(s)
            if not k or k in seen or singular(k) in seen:
                if seen.get(k, seen.get(singular(k))) != a['name']:
                    log(f'dropped typo "{s}" of "{a["name"]}" (clashes with another answer)')
                continue
            if all(w in words for w in k.split()):
                log(f'dropped typo "{s}" of "{a["name"]}" (a real word)')
                continue
            if len(typos) == MAX_TYPOS:
                continue
            seen[k] = a['name']
            typos.append(s)
        a['typos'] = typos

    # 3. broad words must not be accepted answers
    broad = []
    for b in p['broad']:
        k = normalize(b)
        hit = seen.get(k) or seen.get(singular(k))
        if hit:
            log(f'dropped broad word "{b}" (accepted for "{hit}")')
        elif k and k not in [normalize(x) for x in broad]:
            broad.append(b.lower())

    out = {'id': p['id'], 'label': p['label'], 'level': p['level'],
           'text': clean_text(p['text']), 'broad': broad[:6], 'answers': []}
    for a in kept[:MAX_ANSWERS]:
        entry = {'name': a['name'], 'count': a['count']}
        if a['aliases']:
            entry['aliases'] = list(dict.fromkeys(a['aliases']))
        if a['typos']:
            entry['typos'] = a['typos']
        out['answers'].append(entry)
    if len(kept) > MAX_ANSWERS:
        log(f'kept the top {MAX_ANSWERS} of {len(kept)} answers')
    return out


# ---------------------------------------------------------------- review
UK = re.compile(r'\b(colour|flavour|favourite|neighbour|honour|humour|labour|centre|theatre|metre|litre|'
                r'jewellery|aluminium|tyre|pyjamas|organise|realise|apologise|cosy|mum|programme|'
                r'cheque|kerb|storey|travelling|cancelled|moustache|plough|draught|catalogue|'
                r'football pitch|lorry|crisps|nappy|trainers)\b', re.I)
FILLER = set('name a an the something some that you your people of in on with for to is are or and its it thing '
             'things kind type famous popular common'.split())


def content_words(text):
    return {singular(w) for w in normalize(text).split() if w not in FILLER}


def near_duplicates(prompts, existing):
    """Pairs of questions that ask the same thing (same words, or mostly the same answers)."""
    found = []
    pool = [(e['id'], e['text'], {normalize(a['name']) for a in e['answers']}, True) for e in existing]
    for p in prompts:
        words = content_words(p['text'])
        names = {normalize(a['name']) for a in p['answers']}
        for oid, otext, onames, old in pool:
            ow = content_words(otext)
            same_words = words and words == ow
            overlap = len(names & onames) / len(names | onames)
            if same_words or overlap >= 0.6:
                why = 'same wording' if same_words else f'{overlap:.0%} of answers shared'
                found.append((p['id'], oid, why, old))
                break
        pool.append((p['id'], p['text'], names, False))
    return found


# ---------------------------------------------------------------- checks
def run_checks(files, blocked):
    results = []
    prompts, valid = [], True
    for f in files:
        try:
            prompts += json.loads(f.read_text('utf8'))['prompts']
        except Exception as e:  # noqa: BLE001
            valid = False
            results.append(f'FAIL {f.name} is not valid JSON: {e}')
    results.append(f'{"PASS" if valid else "FAIL"} JSON is valid UTF-8 and parses ({len(files)} files)')

    ids = Counter(p['id'] for p in prompts)
    dup = [i for i, c in ids.items() if c > 1]
    bad = [i for i in ids if not re.fullmatch(r'[a-z0-9]+', i)]
    results.append(f'{"FAIL" if dup or bad else "PASS"} ids are unique and lowercase letters/digits only'
                   + (f' (duplicates {dup}, bad {bad})' if dup or bad else ''))

    missing = [p['id'] for p in prompts
               if p.get('label') not in LABELS or p.get('level') not in LEVELS or not p.get('text')
               or not (2 <= len(p.get('broad', [])) <= 6) or not p.get('answers')]
    results.append(f'{"FAIL" if missing else "PASS"} every question has label, level, text, 2-6 broad words and answers'
                   + (f' {missing}' if missing else ''))

    size = [p['id'] for p in prompts if not MIN_ANSWERS <= len(p['answers']) <= MAX_ANSWERS]
    results.append(f'{"FAIL" if size else "PASS"} every question has {MIN_ANSWERS}-{MAX_ANSWERS} answers'
                   + (f' {size}' if size else ''))

    counts = [(p['id'], a['name']) for p in prompts for a in p['answers']
              if not (isinstance(a['count'], int) and not isinstance(a['count'], bool) and a['count'] >= 1)]
    results.append(f'{"FAIL" if counts else "PASS"} every count is an integer of at least 1' + (f' {counts}' if counts else ''))

    coll, broad = [], []
    for p in prompts:
        seen, problems = collisions(p)
        coll += [f'{p["id"]}: {x}' for x in problems]
        for b in p['broad']:
            k = normalize(b)
            if k in seen or singular(k) in seen:
                broad.append(f'{p["id"]}: "{b}"')
    results.append(f'{"FAIL" if coll else "PASS"} no spelling or plural collisions within a question' + (f' {coll[:20]}' if coll else ''))
    results.append(f'{"FAIL" if broad else "PASS"} no broad word is also an accepted answer' + (f' {broad[:20]}' if broad else ''))

    rude = []
    for p in prompts:
        texts = [p['text'], *p['broad'], *(s for s, _, _ in spellings_of(p))]
        rude += [f'{p["id"]}: {b}' for t in texts for b in blocked if f' {b} ' in f' {normalize(t)} ']
    results.append(f'{"FAIL" if rude else "PASS"} no blocked words' + (f' {rude}' if rude else ''))

    long = [p['id'] for p in prompts if len(p['text']) > 90 or not p['text'].endswith(('.', '."'))]
    results.append(f'{"WARN" if long else "PASS"} every text ends with a period and is under 90 characters'
                   + (f' {long}' if long else ''))

    # the game's own checker, on the exact files
    js = (
        "import { readFile } from 'node:fs/promises';"
        "import { checkPrompt, readBlocked } from './api/src/daily/content.js';"
        "const blocked = await readBlocked(); let n = 0, bad = [];"
        "for (const f of process.argv.slice(1)) { const { prompts } = JSON.parse(await readFile(f, 'utf8'));"
        "for (const p of prompts) { n++; bad.push(...checkPrompt(p, blocked)); } }"
        "console.log(JSON.stringify({ n, bad }));"
    )
    try:
        r = subprocess.run(['node', '--input-type=module', '-e', js, *map(str, files)],
                           cwd=ROOT, capture_output=True, text=True, timeout=120)
        game = json.loads(r.stdout)
        results.append(f'{"FAIL" if game["bad"] else "PASS"} the game\'s own checkPrompt() accepts all {game["n"]} questions'
                       + (f' {game["bad"][:20]}' if game['bad'] else ''))
    except Exception as e:  # noqa: BLE001
        results.append(f'WARN could not run the game\'s checkPrompt(): {e}')
    return results


# ---------------------------------------------------------------- main
def main():
    words = {w.strip().lower() for w in DICT.read_text().splitlines()} if DICT.exists() else set()
    blocked = [normalize(re.sub('#.*', '', l)) for l in (CONTENT / 'blocked-words.txt').read_text().splitlines()]
    blocked = [b for b in blocked if b]
    # the bank before these questions were merged in: the committed prompts.json
    # (after merging, the working copy holds the built questions themselves)
    base = subprocess.run(['git', 'show', 'HEAD:api/content/prompts.json'], cwd=ROOT, capture_output=True, text=True)
    existing = json.loads(base.stdout if base.returncode == 0 else (CONTENT / 'prompts.json').read_text('utf8'))['prompts']
    taken_ids = {e['id'] for e in existing}

    raw, errors = read_sources()
    notes = defaultdict(list)
    dropped, ids = [], set()
    built = []
    for p in raw:
        why = None
        if p['label'] not in LABELS or p['level'] not in LEVELS:
            why = f'bad label/level ({p["label"]} {p["level"]})'
        elif not re.fullmatch(r'[a-z0-9]+', p['id']):
            why = 'id must be lowercase letters and digits'
        elif p['id'] in ids:
            why = 'id used twice in the new questions'
        elif p['id'] in taken_ids:
            why = 'id already used in prompts.json'
        if why:
            dropped.append((p['id'], p['text'], why))
            continue
        q = clean(p, words, notes)
        rude = [b for t in [q['text'], *(s for s, _, _ in spellings_of(q))] for b in blocked
                if f' {b} ' in f' {normalize(t)} ']
        if rude:
            dropped.append((q['id'], q['text'], f'blocked word {rude[0]}'))
        elif len(q['answers']) < MIN_ANSWERS:
            dropped.append((q['id'], q['text'], f'only {len(q["answers"])} answers'))
        elif len(q['broad']) < 2:
            dropped.append((q['id'], q['text'], 'fewer than 2 broad words left'))
        elif collisions(q)[1]:
            dropped.append((q['id'], q['text'], 'spelling collision: ' + collisions(q)[1][0]))
        else:
            ids.add(q['id'])
            built.append(q)

    for a, b, why, old in near_duplicates(built, existing):
        dropped.append((a, next(q['text'] for q in built if q['id'] == a),
                        f'near-duplicate of {"existing " if old else ""}"{b}" ({why})'))
    gone = {d[0] for d in dropped}
    built = [q for q in built if q['id'] not in gone]

    flags = []
    for q in built:
        if len(q['text']) > 90:
            flags.append((q['id'], q['text'], f'text is {len(q["text"])} characters'))
        for t in [q['text'], *(a['name'] for a in q['answers'])]:
            if UK.search(t):
                flags.append((q['id'], t, f'UK spelling "{UK.search(t).group(0)}"'))
        if re.search(r'\bU\.S\.|United States', q['text']):
            flags.append((q['id'], q['text'], 'about one country (kept: well-known trivia, but check it suits your players)'))
        total = sum(a['count'] for a in q['answers'])
        share = q['answers'][0]['count'] / total
        if q['label'] == 'herd' and share < 0.2:
            flags.append((q['id'], q['text'], f'herd but top answer is only {share:.0%}'))
        if q['label'] == 'stray' and (share > 0.3 or len(q['answers']) < 12):
            flags.append((q['id'], q['text'], f'stray but top {share:.0%}, {len(q["answers"])} answers'))

    # write
    OUT.mkdir(parents=True, exist_ok=True)
    for old in OUT.glob('prompts-*.json'):
        old.unlink()
    files = []
    for i in range(0, len(built), PER_FILE):
        f = OUT / f'prompts-{i // PER_FILE + 1:03d}.json'
        f.write_text(json.dumps({'prompts': built[i:i + PER_FILE]}, ensure_ascii=False, indent=2) + '\n', 'utf8')
        files.append(f)
    checks = run_checks(files, blocked)

    # report
    grid = Counter((q['level'], q['label']) for q in built)
    n_ans = sum(len(q['answers']) for q in built)
    lines = ['# New questions: build report', '',
             f'Built by `python3 api/scripts/build_prompts.py` from `api/content/source/*.txt`.', '',
             '## Totals', '',
             f'- Questions in: {len(raw)}',
             f'- Questions out: {len(built)} in {len(files)} files ({", ".join(f.name for f in files)})',
             f'- Answers out: {n_ans} (average {n_ans / max(1, len(built)):.1f} a question)',
             f'- Dropped: {len(dropped)}; flagged for a look: {len(flags)}', '',
             '| level | herd | stray | total | share |', '|---|---|---|---|---|']
    for lv in LEVELS:
        t = grid[(lv, 'herd')] + grid[(lv, 'stray')]
        lines.append(f'| {lv} | {grid[(lv, "herd")]} | {grid[(lv, "stray")]} | {t} | {t / max(1, len(built)):.0%} |')
    lines += ['', '## Checks', '', *[f'- {c}' for c in checks], '',
              '## Dropped questions', '']
    lines += [f'- `{i}` "{t}": {why}' for i, t, why in dropped] or ['- none']
    lines += ['', '## Flagged (kept, worth a look)', '']
    lines += [f'- `{i}` "{t}": {why}' for i, t, why in flags] or ['- none']
    lines += ['', '## Assumptions', '',
              '- There were no spreadsheets: the questions and answers were written for this bank, using the '
              '120 questions in `api/content/prompts.json` as the guide for style, answer lists and difficulty.',
              '- No easy questions, by request: the new bank is medium and hard only. The daily planner falls '
              'back to the nearest level when a slot has no question, and the bank already has easy ones.',
              '- Counts are estimates from each answer\'s rank (most popular listed first), not survey data: '
              'herd questions start at 30-50 and fall steeply; stray questions start at 14-24 and fall slowly, '
              'so the long tail sits at 1-3. A few counts were set by hand where two answers are close.',
              '- New ids avoid every id already in `prompts.json`, and questions that repeat an existing one '
              '(same wording, or 60%+ of their combined answers shared) are dropped, so the files can be merged as they are.',
              '- Typos are checked against the macOS word list (`/usr/share/dict/words`); one that is a real '
              'word is dropped.', '',
              '## Clean-up log', '']
    for qid, msgs in notes.items():
        if qid in {q['id'] for q in built}:
            lines += [f'- `{qid}`: ' + '; '.join(msgs)]
    if errors:
        lines += ['', '## Source errors', '', *[f'- {e}' for e in errors]]
    (OUT / 'REPORT.md').write_text('\n'.join(lines) + '\n', 'utf8')

    print('\n'.join(lines[:lines.index('## Dropped questions')]))
    print(f'dropped {len(dropped)}, flagged {len(flags)}, source errors {len(errors)}')
    for e in errors[:20]:
        print('  ERR', e)
    return 0 if all(not c.startswith('FAIL') for c in checks) else 1


if __name__ == '__main__':
    sys.exit(main())
