#!/usr/bin/env python3
"""Pulls whole lists of answers, with their other names, from Wikidata.

    python3 api/scripts/wikidata.py [question ids]   fetch (all, or only these), then write the file below
    python3 api/scripts/wikidata.py --write          only write it, from what was fetched before

Reads   api/content/wikidata.json              what answers each question (see its note)
Writes  api/content/expand/60-wikidata.txt     then run expand_bank.py to merge it
Keeps   api/content/.wikidata-cache/*.json     what was fetched (not in git)

Wikidata is free to use (CC0). It's asked one thing at a time, and waits when told to.
"""
import http.client
import json
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_prompts import normalize, singular  # noqa: E402

CONTENT = Path(__file__).resolve().parents[1] / 'content'
CACHE = CONTENT / '.wikidata-cache'
OUT = CONTENT / 'expand' / '60-wikidata.txt'
MAX_ALIASES = 12
MAX_ANSWERS = 600  # the best known ones; the live check finds the rest
PEOPLE = {'P106'}


def ask(query):
    end = time.time() + 75
    while time.time() < end:
        try:
            req = urllib.request.Request(
                'https://query.wikidata.org/sparql', data=urllib.parse.urlencode({'query': query}).encode(),
                headers={'User-Agent': 'word-game-bank/1.0', 'Accept': 'application/sparql-results+json'})
            d = json.load(urllib.request.urlopen(req, timeout=62))
            return [{k: v['value'].replace('http://www.wikidata.org/entity/', '') for k, v in b.items()} for b in d['results']['bindings']]
        except urllib.error.HTTPError as e:
            if e.code == 429:
                time.sleep(min(60, int(e.headers.get('Retry-After') or 20)))
            elif e.code < 500:
                raise
            else:
                return None  # too much for one query
        except (OSError, ValueError, http.client.HTTPException):  # (cut off half way: again)
            time.sleep(5)
    return None


def values(var, ids):
    return f'VALUES ?{var} {{ {" ".join("wd:" + i for i in ids)} }} '


def paths(prop):
    return '|'.join('wdt:' + p for p in prop.split('|')) if '/' not in prop else f'wdt:{prop}'


def queries(s, narrow_first):
    """The ids that answer a question: written in the order it should be worked out."""
    if s['by'] == 'P171':
        yield values('x', s['of']) + '?i wdt:P171* ?x . '
        return
    kind = values('x', s['of']) + '?c wdt:P279* ?x . ' + f'?i {paths(s["by"])} ?c . '
    if s.get('exact'):
        kind = values('x', s['of']) + f'?i {paths(s["by"])} ?x . '
    elif s['by'] == 'P279':
        kind = values('x', s['of']) + '?i wdt:P279+ ?x . '
    narrow = ''.join(values(f'w{k}', v) + f'?i {paths(p)} ?w{k} . ' for k, (p, v) in enumerate(s.get('with', {}).items()))
    if narrow and narrow_first and not s.get('exact'):
        yield narrow + f'?i {paths(s["by"])} ?c . ?c wdt:P279* ?x . ' + values('x', s['of'])
    else:
        yield kind + narrow


def find(s):
    rest = f'?i wikibase:sitelinks ?n . FILTER(?n >= {s["min"]}) '
    rest += ''.join(f'FILTER EXISTS {{ ?i wdt:{p} [] }} ' for p in s.get('need', []))
    for p, v in s.get('without', {}).items():
        path = 'wdt:P171*' if p == 'P171' else f'wdt:{p}'
        rest += ''.join(f'FILTER NOT EXISTS {{ ?i {path} wd:{x} }} ' for x in v)
    for p, year in s.get('before', {}).items():
        rest += f'?i wdt:{p} ?date . FILTER(YEAR(?date) < {year}) '
    tries = [body + rest for narrow_first in ([True, False] if s.get('with') else [False]) for body in queries(s, narrow_first)]
    if s['min'] >= 20 and s['by'] != 'P171':
        # start from everything that famous: there's far less of it than, say, actors
        narrow = ''.join(f'?i {paths(p)} ?w{k} . ' + values(f'w{k}', v) for k, (p, v) in enumerate(s.get('with', {}).items()))
        step = '+' if s['by'] == 'P279' else '*'
        kind = f'?i {paths(s["by"])} ?x . ' if s.get('exact') else f'?i wdt:P279{step} ?x . ' if s['by'] == 'P279' else f'?i {paths(s["by"])} ?c . ?c wdt:P279* ?x . '
        first = f'?i wikibase:sitelinks ?n . hint:Prior hint:rangeSafe true . FILTER(?n >= {s["min"]}) '
        by_fame = first + narrow + values('x', s['of']) + kind + rest.split(') ', 1)[1]
        tries.insert(0 if s['by'] in ('P106', 'P136') or narrow else 1, by_fame)
    for query in tries:
        rows = ask(f'SELECT DISTINCT ?i ?n WHERE {{ hint:Query hint:optimizer "None" . {query}}}')
        if rows is not None:
            return {r['i']: int(r['n']) for r in rows if r['i'] not in s['of']}
    return None


def names(ids):
    """{ id: [name, other names...] }"""
    out = {}
    for k in range(0, len(ids), 250):
        some = values('i', ids[k:k + 250])  # (in every part: without it, a part looks at all of Wikidata)
        rows = ask('SELECT ?i ?l ?g ?a ?s ?c WHERE { ' + ' UNION '.join('{ ' + some + part + ' }' for part in (
            '?i rdfs:label ?l . FILTER(lang(?l) IN ("en", "mul")) BIND(lang(?l) AS ?g)',
            '?i skos:altLabel ?a . FILTER(lang(?a) IN ("en", "mul"))',
            '?i wdt:P225 ?s .',
            '?i wdt:P1843 ?c . FILTER(lang(?c) = "en")')) + ' }')
        if rows is None:
            return None
        for r in rows:
            e = out.setdefault(r['i'], {'l': [], 'a': [], 's': [], 'c': []})
            for key in 'lasc':
                if key in r and r[key] not in e[key]:
                    # (the English name first: "mul" can be in any language)
                    e[key].insert(0 if r.get('g') == 'en' else len(e[key]), r[key])
    return out


def fetch(only):
    CACHE.mkdir(exist_ok=True)
    spec = json.loads((CONTENT / 'wikidata.json').read_text('utf8'))['questions']
    done = {}
    for pid, s in spec.items():
        if only and pid not in only:
            continue
        key = json.dumps({k: v for k, v in s.items() if k != 'skip'}, sort_keys=True)
        file = CACHE / f'{pid}.json'
        if file.exists() and json.loads(file.read_text())['spec'] == key:
            continue
        if key in done:  # two questions with the same list
            file.write_text(done[key])
            continue
        t = time.time()
        ids = find(s)
        got = names(list(ids)) if ids else ids and None
        if ids is None or (ids and got is None):
            print(f'{pid}: too much to ask for (skipped)', flush=True)
            continue
        items = sorted(({'id': i, 'n': n, **(got or {}).get(i, {})} for i, n in ids.items()), key=lambda x: -x['n'])
        done[key] = json.dumps({'spec': key, 'items': items}, ensure_ascii=False)
        file.write_text(done[key])
        print(f'{pid}: {len(items)} ({time.time() - t:.0f}s)', flush=True)
        time.sleep(1)


MONTHS = r'(January|February|March|April|May|June|July|August|September|October|November|December)'
LATIN = re.compile(r'[A-Za-zÀ-ɏ0-9]')


def clean(name):
    """A name the way a person would type it, or None when it isn't one."""
    name = re.sub(r'\s*\([^)]*\)\s*$', '', name).replace('’', "'").strip()
    name = re.sub(r'(?<=\w)-shi$', '', name)  # (Japanese for "city")
    name = name.split(' / ')[0]  # "Aoraki / Mount Cook"
    name = re.sub(r' (PAT|PDO|PGI|DOP|IGP|AOP|DOC|DOCG)$', '', name)
    if ';' in name or '=' in name or '~' in name or '|' in name or name.startswith('#'):
        return None
    if ':' in name:
        name = name.replace(':', '')  # (a colon sets a count in the expand files)
    letters = sum(c.isalpha() for c in name)
    if len(name) < 2 or len(name) > 60 or letters < 2 or not all(LATIN.match(c) or not c.isalpha() for c in name):
        return None
    # moons called S/2003 J 16, files, dates
    if re.match(r'^[A-Z]/\d', name) or re.search(r'\.(css|js|php|svg)$', name, re.I) or re.match(MONTHS + r' \d+$', name):
        return None
    if re.search(r'\b(at|in) the \d{4}\b|\b(19|20)\d\d (Summer|Winter|FIFA|season)', name):  # one event, not the thing
        return None
    if re.match(r'^(list of|category|q\d+$|cookbook|template|wikipedia)', name, re.I):
        return None
    k = normalize(name)
    return re.sub(r'\s+', ' ', name) if k and re.search('[a-z]', k) else None


def surname(name):
    last = name.split()[-1]
    return last if len(name.split()) > 1 and len(last) > 3 and last[0].isupper() and last.isalpha() else None


def entries(s, items):
    """[(name, [other names])], best known first. A name beats the same words as someone else's other name."""
    rows, taken = [], set()
    skip = {singular(normalize(x)) for x in s.get('skip', [])}
    for it in items:
        labels = [x for x in map(clean, it.get('l', [])) if x]
        science = {normalize(x) for x in it.get('s', [])}
        common = [x for x in map(clean, it.get('c', [])) if x]
        label = next((x for x in labels if normalize(x) not in science), None) or (common[0] if common else None)
        if not label or (science and normalize(label) in science):
            continue
        k = singular(normalize(label))
        if k in taken or k in skip or (s['by'] == 'P171' and ' and ' in label):
            continue
        taken.add(k)
        rows.append((label, k, [x for x in map(clean, it.get('a', []) + common + labels) if x and normalize(x) not in science]))
    out, used = [], set(taken)
    for label, k, others in rows:
        keep = []
        for o in others:
            ko = singular(normalize(o))
            # one or two letters, or initials: too little to go on
            if ko in used or len(ko.replace(' ', '')) < 3:
                continue
            used.add(ko)
            keep.append(o)
        last = surname(label) if s['by'] in PEOPLE else None
        if last and singular(normalize(last)) not in used:  # the best known one gets the surname
            used.add(singular(normalize(last)))
            keep = ['^' + last, *keep]
        out.append((label, keep[:MAX_ALIASES]))
    return out[:MAX_ANSWERS]


def write():
    spec = json.loads((CONTENT / 'wikidata.json').read_text('utf8'))['questions']
    lines = ['# Pulled from Wikidata (CC0) by api/scripts/wikidata.py: change wikidata.json, not this file.']
    total = 0
    for pid, s in spec.items():
        file = CACHE / f'{pid}.json'
        if not file.exists():
            continue
        found = entries(s, json.loads(file.read_text())['items'])
        if not found:
            continue
        total += len(found)
        lines += [pid, *('  ' + ' '.join([name, *(o if o[0] == '^' else '=' + o for o in others)]) for name, others in found)]
    OUT.write_text('\n'.join(lines) + '\n', 'utf8')
    print(f'{total} answers written to {OUT.name}')


if __name__ == '__main__':
    args = sys.argv[1:]
    if '--write' not in args:
        fetch(set(args))
    write()
