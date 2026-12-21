#!/usr/bin/env python3
"""Generates answers for the spelling, rhyming and word-play questions from
real English word lists, so they accept (nearly) every word that fits.

    pip install wordfreq pronouncing nltk          # once
    python3 -c "import nltk; nltk.download('wordnet')"
    python3 api/scripts/gen_words.py

Writes api/content/expand/11-generated-words.txt, merged into the bank by
api/scripts/expand_bank.py. Words come from wordfreq's list of English words
in use, kept only when WordNet knows them as an ordinary (lowercase) word, or
they're very common and in the system dictionary (the, and, with), so names
and junk are left out. Each question keeps its most common fits, up to LIMIT.
"""
import re
import sys
from collections import defaultdict
from pathlib import Path

try:
    import pronouncing
    from nltk.corpus import wordnet as wn
    from wordfreq import top_n_list, zipf_frequency
    wn.synsets('test')
except (ImportError, LookupError):
    sys.exit("needs: pip install wordfreq pronouncing nltk, then nltk.download('wordnet')")

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_prompts import singular  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'api' / 'content' / 'expand' / '11-generated-words.txt'
LIMIT = 250
MIN_ZIPF = 2.3  # about once in 5 million words: rare, but a real word people know

web2 = set()
for w in Path('/usr/share/dict/words').read_text().split():
    if w.islower():
        web2.add(w)
pronouncing.init_cmu()


def ordinary(w, pos=None):
    """WordNet knows w (or its base form) as a lowercase word, not only as a name."""
    base = wn.morphy(w, pos) if pos else wn.morphy(w)
    return any(l.name() in (w, base) for syn in wn.synsets(w, pos) for l in syn.lemmas())


CONTENT = ROOT / 'api' / 'content'
_lines = [l.split('#')[0].strip().lower() for f in ('blocked-words.txt', 'blocked-learn.txt')
          for l in (CONTENT / f).read_text().splitlines()]
ROOTS = [l[:-1] for l in _lines if l.endswith('*')]
BLOCK = {l for l in _lines if l and not l.endswith('*')} | set('''nigger nigga fag faggot cunt fuck shit bitch slut whore rape rapist nazi dick cock pussy tit tits twat
wank wanker porn porno sex sexy anal anus penis vagina boob boobs nude naked dildo cum horny kill killer suicide
crap damn hell piss bastard ass asses arse retard retarded gay homo dyke jizz semen orgasm erotic queer kike
spic chink gook coon negro paki wop jap tranny skank hoe hoes thot milf incest pedo heroin cocaine meth
gypsy gypsies yrs'''.split())

FREQ = {}
for w in top_n_list('en', 120000):
    if not re.fullmatch(r'[a-z]+', w) or w in BLOCK or any(r in w for r in ROOTS) or len(w) < 2:
        continue
    z = zipf_frequency(w, 'en')
    if z < MIN_ZIPF:
        continue
    if ordinary(w) or (w in web2 and z >= 4.0):
        FREQ[w] = z
WORDS = sorted(FREQ, key=lambda w: -FREQ[w])
# a plural or -s form whose singular is also a word is the same answer to the game
BASE = [w for w in WORDS if singular(w) == w or singular(w) not in FREQ]


def cap(name):
    return name[:1].upper() + name[1:]


def pick(test, pool=BASE, limit=LIMIT):
    out, keys = [], set()
    for w in pool:
        if test(w) and singular(w) not in keys:
            keys.add(singular(w))
            out.append(w)
            if len(out) == limit:
                break
    return out


def can_make(word, letters):
    pool = list(letters)
    for ch in word:
        if ch not in pool:
            return False
        pool.remove(ch)
    return True


def rhymes(word):
    found = set(pronouncing.rhymes(word))
    return pick(lambda w: w in found and w != word, WORDS, 300)


def homophones():
    by_sound = defaultdict(set)
    for w in BASE:
        if FREQ[w] < 3.0 or len(w) < 3:
            continue
        for ph in pronouncing.phones_for_word(w)[:1]:
            by_sound[ph].add(w)
    groups = [g for g in by_sound.values() if len({singular(x) for x in g}) > 1]
    words = {w for g in groups for w in g}
    return pick(lambda w: w in words, WORDS, 400)


NUMBERS = 'one two three four five six seven eight nine ten eleven twelve twenty hundred'.split()
BODY = ('arm leg ear eye lip hip toe shin chin rib hand knee nose back head foot neck chest heel nail palm '
        'brow lash jaw gum hair skin bone lung liver heart thumb wrist ankle elbow face tooth tongue cheek '
        'navel spine colon vein').split()
ANIMALS = ('cat dog rat bat ant cow pig bee owl ape eel emu fox hen yak ram elk gnu ewe asp boa cod doe '
           'kid koi mole mule seal bear deer lion wolf hare goat lamb crow dove duck frog gull hawk lark '
           'mink moth newt slug swan toad wasp worm crab clam colt foal mare stag boar bull calf mouse '
           'horse snake tiger whale camel eagle otter raven sheep skunk sloth')
ANIMALS = ANIMALS.split()


def hidden(parts):
    def test(w):
        return any(p in w and p != w and singular(w) != p for p in parts) and len(w) >= 4
    return test


# after "moon": moonlight, moonbeam (the rest of the word must be a word too)
def after(stem):
    return [(w, w[len(stem):]) for w in pick(
        lambda w: w.startswith(stem) and len(w) - len(stem) >= 2 and FREQ.get(w[len(stem):], 0) >= 3.0, BASE, 120)]


# before "ball": basketball -> Basket
def before(stem):
    return [(w[:-len(stem)], w) for w in pick(
        lambda w: w.endswith(stem) and len(w) - len(stem) >= 2 and FREQ.get(w[:-len(stem)], 0) >= 3.0, WORDS, 120)]


def main():
    q = {}
    has = lambda pat: (lambda w: re.search(pat, w) is not None)
    q['novowel'] = pick(lambda w: len(w) >= 3 and 'y' in w and not re.search('[aeiou]', w))
    q['allvowels'] = pick(lambda w: all(v in w for v in 'aeiou'))
    q['doubledouble'] = pick(has(r'([a-z])\1.*([a-z])\2'))
    q['zz'] = pick(has('zz'))
    q['xword'] = pick(lambda w: len(w) >= 3 and 'x' in w[1:-1])
    q['endsz'] = pick(lambda w: w.endswith('z') and len(w) >= 3)
    q['ology'] = pick(lambda w: w.endswith('ology'))
    q['ful'] = pick(lambda w: w.endswith('ful') and len(w) > 4)
    q['dis'] = pick(lambda w: w.startswith('dis') and len(w) > 4)
    q['pre'] = pick(lambda w: w.startswith('pre') and len(w) > 4)
    q['ship'] = pick(lambda w: w.endswith('ship') and len(w) > 5)
    q['hood'] = pick(lambda w: w.endswith('hood') and len(w) > 5)
    for sub in ('cat', 'ant', 'pen', 'ear', 'art'):
        q[f'contain{sub}'] = pick(lambda w, sub=sub: sub in w and w != sub)
    q['startend'] = pick(lambda w: len(w) >= 3 and w[0] == w[-1])
    q['anagramlisten'] = pick(lambda w: len(w) >= 3 and FREQ[w] >= 3.0 and can_make(w, 'listen'), WORDS)
    q['anagramheart'] = pick(lambda w: len(w) >= 3 and FREQ[w] >= 3.0 and can_make(w, 'heart'), WORDS)
    q['anagramstar'] = pick(lambda w: len(w) >= 3 and FREQ[w] >= 3.0 and can_make(w, 'master'), WORDS)
    q['longword'] = pick(lambda w: len(w) >= 14)
    q['qword'] = pick(lambda w: w.startswith('q') and len(w) >= 3)
    q['quword'] = pick(lambda w: w.startswith('qu') and len(w) >= 4)
    q['endx'] = pick(lambda w: w.endswith('x') and len(w) >= 3)
    q['threeletter'] = pick(lambda w: len(w) == 3, WORDS, 600)
    q['eiword'] = pick(has('ei'))
    q['ieword'] = pick(has('ie'))
    q['doubleo'] = pick(has('oo'))
    q['doublee'] = pick(has('ee'))
    q['doublel'] = pick(has('ll'))
    q['ph'] = pick(lambda w: w.startswith('ph') and len(w) >= 4)
    q['wr'] = pick(lambda w: w.startswith('wr'))
    q['ough'] = pick(has('ough'))
    q['ght'] = pick(lambda w: w.endswith('ght'))
    q['tionword'] = pick(lambda w: w.endswith('tion') and len(w) > 5)
    q['unword'] = pick(lambda w: w.startswith('un') and len(w) > 4)
    q['afterout'] = pick(lambda w: w.startswith('out') and len(w) > 5)
    q['afterover'] = pick(lambda w: w.startswith('over') and len(w) > 6)
    q['afterunder'] = pick(lambda w: w.startswith('under') and len(w) > 7)
    q['palindrome'] = pick(lambda w: len(w) >= 3 and w == w[::-1], WORDS)
    q['palindrometwo'] = pick(lambda w: len(w) >= 3 and w[::-1] != w and FREQ.get(w[::-1], 0) >= 2.8 and FREQ[w] >= 2.8, WORDS)
    q['numberinword'] = pick(hidden(NUMBERS))
    q['bodypartinword'] = pick(hidden(BODY))
    q['animalinword'] = pick(hidden(ANIMALS))
    q['homophone'] = homophones()
    # a thing called "-ing" that isn't a form of a verb: king, ceiling, morning
    q['ingword'] = pick(lambda w: w.endswith('ing') and len(w) > 3 and wn.morphy(w, wn.VERB) is None
                        and any(l.name() == w for syn in wn.synsets(w) for l in syn.lemmas()))
    q['nounverb'] = pick(lambda w: len(w) >= 3 and all(any(l.name() == w for syn in wn.synsets(w, pos) for l in syn.lemmas())
                                                       for pos in (wn.NOUN, wn.VERB)), BASE, 400)
    for qid, word in [('rhymecat', 'cat'), ('rhymefun', 'fun'), ('rhymedog', 'dog'), ('rhymered', 'red'),
                      ('rhymepie', 'pie'), ('rhymerain', 'rain'), ('rhymenose', 'nose'), ('rhymebell', 'bell'),
                      ('rhymeboat', 'boat'), ('rhymemouse', 'mouse'), ('rhymecheese', 'cheese'), ('rhymeday', 'day'),
                      ('rhymelight', 'light'), ('rhymebear', 'bear'), ('rhymecake', 'cake'), ('rhymemoon', 'moon'),
                      ('rhymering', 'ring'), ('rhymeblue', 'blue'), ('rhymego', 'go'), ('rhymebee', 'bee'),
                      ('rhymecook', 'book'), ('rhymetime', 'time'), ('rhymecar', 'car')]:
        q[qid] = rhymes(word)

    lines = ['# Generated by api/scripts/gen_words.py. Do not edit by hand: change the script and run it again.', '']

    def write(qid, items):
        lines.append(qid)
        for i in range(0, len(items), 15):
            lines.append('  ' + '; '.join(items[i:i + 15]))
        lines.append('')

    for qid, words in q.items():
        write(qid, [cap(w) for w in words])

    afters = {'aftermoon': 'moon', 'afterrain': 'rain', 'afterstar': 'star', 'afterbutter': 'butter',
              'afterfoot': 'foot', 'afterback': 'back', 'aftereye': 'eye', 'afterhand': 'hand', 'aftersand': 'sand',
              'afterice': 'ice', 'afterhome': 'home', 'aftercup': 'cup', 'afternight': 'night', 'afterair': 'air',
              'afternews': 'news', 'aftersun': 'sun', 'afterpop': 'pop', 'aftertooth': 'tooth', 'afterhot': 'hot',
              'aftercheese': 'cheese', 'aftergold': 'gold', 'afterfire': 'fire', 'afterwater': 'water',
              'afterbook': 'book', 'aftersnow': 'snow', 'afterhead': 'head', 'aftersea': 'sea',
              'afterbirthday': 'birthday'}
    for qid, stem in afters.items():
        write(qid, [f'{cap(w)} ={rest}' for w, rest in after(stem)])
    befores = {'beforelight': 'light', 'beforebird': 'bird', 'beforefish': 'fish', 'beforeberry': 'berry',
               'beforestorm': 'storm', 'beforework': 'work', 'beforeway': 'way', 'beforepaper': 'paper',
               'beforeroom': 'room', 'beforeline': 'line', 'beforestone': 'stone', 'beforebox': 'box',
               'beforeland': 'land', 'beforeball': 'ball', 'beforebear': 'bear', 'beforefly': 'fly',
               'beforehouse': 'house', 'beforeman': 'man', 'beforeboard': 'board', 'beforecake': 'cake'}
    for qid, stem in befores.items():
        write(qid, [f'{cap(first)} ={whole}' for first, whole in before(stem)])
    ccp = before('cake') + before('cream') + before('pie')
    write('cakecreampie', [f'{cap(first)} ={whole}' for first, whole in ccp])

    # answers already in the bank: "Birthday cake" also accepts "cake", "Goldfish" also "gold"
    import json
    bank = {p['id']: p for p in json.loads((CONTENT / 'prompts.json').read_text('utf8'))['prompts']}
    lines.append('# the short form of answers already in the bank')
    for qid, stem in afters.items():
        extra = []
        for a in bank[qid]['answers']:
            flat = re.sub(r'[^a-z]', '', a['name'].lower())
            if flat.startswith(stem) and len(flat) - len(stem) >= 2:
                extra.append(f"{a['name']} ={flat[len(stem):]}")
        write(qid, extra)
    for qid, stem in befores.items():
        extra = []
        for a in bank[qid]['answers']:
            flat = re.sub(r'[^a-z]', '', a['name'].lower())
            if flat.endswith(stem) and len(flat) - len(stem) >= 2:
                extra.append(f"{a['name']} ={flat[:-len(stem)]}")
        write(qid, extra)

    OUT.write_text('\n'.join(lines), 'utf8')
    print(f'wrote {OUT}: {sum(len(v) for v in q.values())} word answers')


if __name__ == '__main__':
    main()
