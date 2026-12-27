#!/usr/bin/env python3
"""Adds more answers to questions already in the bank.

    python3 api/scripts/expand_bank.py            merge, then print a summary
    python3 api/scripts/expand_bank.py --check    only show what would change
    python3 api/scripts/expand_bank.py --base REV start from prompts.json as it was at a git revision

Reads   api/content/expand/*.txt     extra answers for existing questions
Writes  api/content/prompts.json     (in place, same formatting)
        api/content/expand/REPORT.md

Format (the same answer syntax as api/content/source, without text or broad words):

    # a comment
    fruit                                  the id of a question already in prompts.json
      Soursop =guanabana ~sour sop; Durian:2; Rambutan

"=x" adds an alias, "~x" a typo, ":3" sets the starting count (default 1: a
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
    by_name = {a['name']: a for a in p['answers']}
    rude = lambda s: any(f' {b} ' in f' {normalize(s)} ' for b in blocked)
    added = 0

    def free(k, owner):
        return k and k not in broad and seen.get(k, owner) == owner and seen.get(singular(k), owner) == owner

    for a in new:
        name = sentence_case(a['name'])
        k = normalize(name)
        if not k or rude(name):
            log(f'skipped "{name}" (empty or blocked word)')
            continue
        if k in broad or singular(k) in broad:
            continue  # the question says this is too broad
        owner = seen.get(k) or seen.get(singular(k))
        if not owner:  # one of its other names is already an answer: the same thing
            owner = next((seen.get(normalize(s)) or seen.get(singular(normalize(s))) for s in a['aliases']
                          if seen.get(normalize(s)) or seen.get(singular(normalize(s)))), None)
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
                if ks and ks not in seen and singular(ks) not in seen and ks not in broad and not rude(s):
                    target.setdefault('aliases', []).append(s)
                    seen[ks] = seen[singular(ks)] = owner
            for s in a['typos']:
                ks = normalize(s)
                known = target.get('typos', [])
                if ks and ks not in seen and ks not in broad and not rude(s) and len(known) < MAX_TYPOS \
                        and not all(w in words for w in ks.split()):
                    target['typos'] = [*known, s]
                    seen[ks] = owner
            continue
        entry = {'name': name, 'count': a['count'] or 1}
        seen[k] = seen[singular(k)] = name
        aliases = []
        for s in a['aliases']:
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
            if not ks or ks in seen or ks in broad or rude(s):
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
    adds, errors = read_expansions()
    errors += [f'unknown question id "{i}"' for i in adds if i not in by_id]
    notes = defaultdict(list)
    before = {p['id']: len(p['answers']) for p in bank['prompts']}
    total = 0
    for pid, new in adds.items():
        if pid in by_id:
            total += merge(by_id[pid], new, words, blocked, notes[pid].append)

    under = sorted((len(p['answers']), p['id'], p['text']) for p in bank['prompts'] if len(p['answers']) < 50)
    sizes = [len(p['answers']) for p in bank['prompts']]
    lines = [
        '# Answer bank expansion: report', '',
        'Built by `python3 api/scripts/expand_bank.py` from `api/content/expand/*.txt`.', '',
        f'- Questions: {len(sizes)}',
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
