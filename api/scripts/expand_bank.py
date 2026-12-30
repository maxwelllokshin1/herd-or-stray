#!/usr/bin/env python3
"""Adds more answers to questions already in the bank.

    python3 api/scripts/expand_bank.py            merge, then print a summary
    python3 api/scripts/expand_bank.py --check    only show what would change
    python3 api/scripts/expand_bank.py --base REV start from prompts.json as it was at a git revision

Reads   api/content/expand/*.txt     extra answers for existing questions
        api/content/shared.txt       which questions share their answers
        api/content/source/30-*.txt and up   new questions (the format is in build_prompts.py):
                                     ones the bank doesn't have yet are added
Writes  api/content/prompts.json     (in place, same formatting)
        api/content/expand/REPORT.md

Format (the same answer syntax as api/content/source, without text or broad words):

    # a comment
    fruit                                  the id of a question already in prompts.json
      Soursop =guanabana ~sour sop; Durian:2; Rambutan

"=x" adds an alias, "~x" a typo, "^x" a surname (an alias that two people can
share, so it never makes them the same answer), ":3" sets the starting count (default 1: a
new answer starts as rare as it gets, so it scores well on Stray questions and
grows as players pick it). Answers already accepted for the question (by name,
alias or plural) are skipped, but their new aliases are added. Anything that
would break the game's rules (one spelling pointing to two answers, a broad
word that is also an answer, a blocked word) is dropped and logged.
"""
import json
import re
import subprocess
import sys
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_prompts  # noqa: E402
from build_prompts import normalize, singular, parse_answer, sentence_case  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
CONTENT = ROOT / 'api' / 'content'
BANK = CONTENT / 'prompts.json'
EXPAND = CONTENT / 'expand'
DICT = Path('/usr/share/dict/words')
MAX_TYPOS = 3


def read_expansions():
    adds, errors = defaultdict(list), []
    for f in sorted(EXPAND.glob('*.txt')):
        cur = None
        for n, line in enumerate(f.read_text('utf8').splitlines(), 1):
            if not line.strip() or line.lstrip().startswith('#'):
                continue
            if not line[0].isspace():
                cur = line.split('|')[0].strip()
                continue
            if cur is None:
                errors.append(f'{f.name}:{n}: answers with no question id above them')
                continue
            adds[cur] += [parse_answer(x) for x in line.split(';') if x.strip()]
    return adds, errors


# The game's kindOf rule (api/src/daily/text.js): a guess whose last words are an
# answer counts as that answer. On a herd question a new niche variant of an answer
# ("buffalo wings" for Wings) would pull those guesses away from the popular
# answer, so it becomes another name for it instead.
TEXT_JS = (ROOT / 'api/src/daily/text.js').read_text()
NOT_A_KIND = {t.strip() for t in re.search(r'const NOT_A_KIND = new Set\(\s*`([^`]*)`', TEXT_JS).group(1).split('|')}
NOT_REAL = set(re.findall(r"'(\w+)'", re.search(r'const NOT_REAL = new Set\(\[([^\]]*)\]', TEXT_JS).group(1)))


def kind_of(text, seen):
    words = text.split(' ')
    for i in range(1, len(words)):
        tail = ' '.join(words[i:])
        if tail not in seen:
            continue
        if any(w in NOT_REAL for w in words[:i]) or f'{words[i - 1]} {tail}' in NOT_A_KIND:
            return None
        return seen[tail]
    return None


def join_doubles(p, log):
    """One answer that got in twice ("Smorrebrod" and "Smørrebrød"): the first one keeps both counts."""
    seen, kept = {}, []
    for a in p['answers']:
        first = seen.get(normalize(a['name']))
        if first:
            log(f'"{a["name"]}" joined to "{first["name"]}"')
            first['count'] += a['count']
        else:
            kept.append(a)
            seen.setdefault(normalize(a['name']), a)
        target = first or a
        for key in ('aliases', 'typos'):
            mine = [s for s in a.get(key, []) if seen.setdefault(normalize(s), target) is target]
            if first:
                have = {normalize(s) for s in [first['name'], *first.get('aliases', []), *first.get('typos', [])]}
                mine = [*first.get(key, []), *(s for s in mine if normalize(s) not in have)]
            if mine:
                target[key] = mine
            else:
                target.pop(key, None)
    p['answers'] = sorted(kept, key=lambda a: -a['count'])


def merge(p, new, words, blocked, log):
    seen = {}  # every key the game would look up -> answer name
    for a in p['answers']:
        for s in [a['name'], *a.get('aliases', [])]:
            k = normalize(s)
            seen.setdefault(k, a['name'])
            seen.setdefault(singular(k), a['name'])
        for s in a.get('typos', []):
            seen.setdefault(normalize(s), a['name'])
    broad = {normalize(b) for b in p.get('broad', [])}
    broad |= {singular(b) for b in broad}
    is_broad = lambda k: k in broad or singular(k) in broad
    by_name = {a['name']: a for a in p['answers']}
    rude = lambda s: any(f' {b} ' in f' {normalize(s)} ' for b in blocked)
    added = 0

    def free(k, owner):
        return k and not is_broad(k) and seen.get(k, owner) == owner and seen.get(singular(k), owner) == owner

    for a in new:
        name = sentence_case(a['name'])
        k = normalize(name)
        if not k or rude(name):
            log(f'skipped "{name}" (empty or blocked word)')
            continue
        if is_broad(k):
            continue  # the question says this is too broad
        owner = seen.get(k) or seen.get(singular(k))
        if not owner:  # one of its other names is already an answer: the same thing (unless they name two)
            owners = {seen.get(normalize(s)) or seen.get(singular(normalize(s))) for s in a['aliases']} - {None}
            owner = owners.pop() if len(owners) == 1 else None
        if not owner and p['label'] == 'herd':
            owner = kind_of(singular(k), seen)
            # only when its ending is the answer's own name: "dutch flag" is no
            # kind of American flag just because "flag" is another name for it
            if owner and not any(normalize(owner) in (t, singular(t)) or singular(normalize(owner)) == t
                                 for t in [' '.join(k.split()[i:]) for i in range(1, len(k.split()))]):
                owner = None
            if owner:
                log(f'{p["id"]}: "{name}" folded into "{owner}" (a kind of it; herd question)')
        if owner:  # already accepted: keep any new other names for it
            target = by_name[owner]
            for s in [name, *a['aliases']]:
                ks = normalize(s)
                if ks and ks not in seen and singular(ks) not in seen and not is_broad(ks) and not rude(s):
                    target.setdefault('aliases', []).append(s)
                    seen[ks] = seen[singular(ks)] = owner
            for s in a['typos']:
                ks = normalize(s)
                known = target.get('typos', [])
                if ks and ks not in seen and not is_broad(ks) and not rude(s) and len(known) < MAX_TYPOS \
                        and not all(w in words for w in ks.split()):
                    target['typos'] = [*known, s]
                    seen[ks] = owner
            continue
        entry = {'name': name, 'count': a['count'] or 1}
        seen[k] = seen[singular(k)] = name
        aliases = []
        for s in [*a['aliases'], *a.get('surnames', [])]:
            ks = normalize(s)
            if ks in (k, singular(k)) or ks in aliases:
                continue
            if free(ks, name) and not rude(s):
                aliases.append(s)
                seen[ks] = seen[singular(ks)] = name
            else:
                log(f'dropped alias "{s}" of "{name}" (taken or broad)')
        typos = []
        for s in a['typos']:
            ks = normalize(s)
            if not ks or ks in seen or is_broad(ks) or rude(s):
                continue
            if all(w in words for w in ks.split()):
                continue  # a real word is not a typo
            if len(typos) < MAX_TYPOS:
                typos.append(s)
                seen[ks] = name
        if aliases:
            entry['aliases'] = aliases
        if typos:
            entry['typos'] = typos
        p['answers'].append(entry)
        by_name[name] = entry
        added += 1
    p['answers'].sort(key=lambda a: -a['count'])  # stable: ties keep their order
    return added


def new_questions(by_id, words, notes):
    """Questions from source/30-*.txt and up that the bank doesn't have yet."""
    build_prompts.MAX_ANSWERS = 200  # (whole lists, not just the favourites)
    prompts, errors = build_prompts.read_sources()
    fresh = [p for p in prompts if int(p['src'].split('-')[0]) >= 30 and p['id'] not in by_id]
    return [build_prompts.clean(p, words, notes) for p in fresh], errors


def as_new(a, count=1):
    return {'name': a['name'], 'aliases': list(a.get('aliases', [])), 'typos': list(a.get('typos', [])), 'count': count}


def share(by_id, words, blocked, notes):
    """content/shared.txt: answers that belong on other lists too, and other names the lists have in common."""
    added, errors = 0, []
    for line in (CONTENT / 'shared.txt').read_text('utf8').splitlines():
        line = line.split('#')[0].strip()
        if not line:
            continue
        same = line.startswith('=')
        ids = line.replace('=', ' ').replace('<', ' ').split()
        errors += [f'shared.txt: unknown question id "{i}"' for i in ids if i not in by_id]
        ids = [i for i in ids if i in by_id]
        if not same:
            target = by_id[ids[0]]
            for i in ids[1:]:
                added += merge(target, [as_new(a) for a in by_id[i]['answers']], words, blocked, notes[ids[0]].append)
            continue
        lists = {i: {normalize(a['name']): a for a in by_id[i]['answers']} for i in ids}
        for i in ids:
            known = [as_new(a) for j in ids if j != i for k, a in lists[j].items() if k in lists[i] and (a.get('aliases') or a.get('typos'))]
            merge(by_id[i], known, words, blocked, notes[i].append)
    return added, errors


def game_check():
    js = (
        "import { readBank, checkPrompt, readBlocked } from './api/src/daily/content.js';"
        "const blocked = await readBlocked(); const bad = [];"
        "for (const p of await readBank()) bad.push(...checkPrompt(p, blocked));"
        "console.log(JSON.stringify(bad));"
    )
    r = subprocess.run(['node', '--input-type=module', '-e', js], cwd=ROOT, capture_output=True, text=True)
    return json.loads(r.stdout) if r.returncode == 0 else [r.stderr.strip()]


def main():
    dry = '--check' in sys.argv
    words = {w.strip().lower() for w in DICT.read_text().splitlines()} if DICT.exists() else set()
    blocked = [normalize(re.sub('#.*', '', l)) for l in (CONTENT / 'blocked-words.txt').read_text().splitlines()]
    blocked = [b for b in blocked if b]
    raw = BANK.read_text('utf8')
    base = sys.argv[sys.argv.index('--base') + 1] if '--base' in sys.argv else None
    if base:
        r = subprocess.run(['git', 'show', f'{base}:api/content/prompts.json'], cwd=ROOT, capture_output=True, text=True)
        if r.returncode:
            sys.exit(r.stderr)
        bank = json.loads(r.stdout)
    else:
        bank = json.loads(raw)
    by_id = {p['id']: p for p in bank['prompts']}
    notes = defaultdict(list)
    for p in bank['prompts']:
        join_doubles(p, notes[p['id']].append)
    adds, errors = read_expansions()
    errors += [f'unknown question id "{i}"' for i in adds if i not in by_id]
    before = {p['id']: len(p['answers']) for p in bank['prompts']}
    fresh, bad_lines = new_questions(by_id, words, notes)
    bank['prompts'] += fresh
    by_id.update({p['id']: p for p in fresh})
    errors = [e for e in errors if not any(f'"{p["id"]}"' in e for p in fresh)] + bad_lines
    total = 0
    for pid, new in adds.items():
        if pid in by_id:
            total += merge(by_id[pid], new, words, blocked, notes[pid].append)
    more, bad_lines = share(by_id, words, blocked, notes)
    total += more
    errors += bad_lines

    under = sorted((len(p['answers']), p['id'], p['text']) for p in bank['prompts'] if len(p['answers']) < 50)
    sizes = [len(p['answers']) for p in bank['prompts']]
    lines = [
        '# Answer bank expansion: report', '',
        'Built by `python3 api/scripts/expand_bank.py` from `api/content/expand/*.txt`.', '',
        f'- Questions: {len(sizes)} ({len(fresh)} new)',
        f'- Answers before: {sum(before.values())}; after: {sum(sizes)} (+{total})',
        f'- Smallest question: {min(sizes)} answers; median {sorted(sizes)[len(sizes) // 2]}; largest {max(sizes)}',
        f'- Questions under 50 answers: {len(under)}', '',
    ]
    if errors:
        lines += ['## Errors', '', *[f'- {e}' for e in errors], '']
    if under:
        lines += ['## Under 50 answers', '', '| answers | id | question |', '|---|---|---|',
                  *[f'| {n} | `{i}` | {t} |' for n, i, t in under], '']
    dups = []
    for p in bank['prompts']:
        names = {normalize(a['name']): a['name'] for a in p['answers']}
        for n, name in names.items():
            words = n.split()
            for i in range(1, len(words)):
                tail = ' '.join(words[i:])
                if tail in names and len(tail) > 3:
                    dups.append(f'`{p["id"]}`: "{name}" / "{names[tail]}"')
                    break
    if dups:
        lines += ['## Possible duplicates (one name ends with another)', '', *[f'- {d}' for d in dups], '']
    logged = [(i, m) for i, ms in notes.items() for m in ms]
    if logged:
        lines += ['## Clean-up log', '', *[f'- `{i}`: {m}' for i, m in logged], '']
    report = '\n'.join(lines)

    if dry:
        print(report)
        return
    BANK.write_text(json.dumps(bank, indent=2, ensure_ascii=False) + '\n', 'utf8')
    (EXPAND / 'REPORT.md').write_text(report, 'utf8')
    bad = game_check()
    print('\n'.join(lines[:10]))
    if errors:
        print('ERRORS:', *errors, sep='\n  ')
    if bad:
        BANK.write_text(raw, 'utf8')  # never leave a bank the game would refuse
        print('checkPrompt FAILED, prompts.json restored:', *bad[:30], sep='\n  ')
        sys.exit(1)
    print("checkPrompt: all questions pass")


if __name__ == '__main__':
    main()
