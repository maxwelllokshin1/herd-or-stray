#!/usr/bin/env python3
"""Shares answers between questions: whatever is right for a narrow question
("a bird of prey") is right for the broad one above it ("a bird") too, so a
niche answer added in one place counts everywhere it should.

    python3 api/scripts/gen_umbrella.py && python3 api/scripts/expand_bank.py

Writes api/content/expand/50-umbrellas.txt. New answers start at a count of 1, as
rare as it gets. Run it again after adding answers to a narrow question.
"""
import json
import re
from pathlib import Path

CONTENT = Path(__file__).resolve().parents[1] / 'content'

# broad question: the narrow ones whose every answer also fits it. Look through
# the narrow list first: "an animal raised for food" has Pork, which is no farm animal
UNDER = {
    'bird': 'birdprey seabird flightless colorfulbird',
    'fruit': 'berry citrus fruitexotic',
    'vegetable': 'greenveg vegexotic',
    'dessert': 'dessertworld icecreamtreat cakeflavor pie2',
    'sport': 'olympicsport watersport teamsport martialart icesport noball',
    'drink': 'sodabrand coffeedrink tea',
    'bug': 'insectfly',
    'oceananimal': 'shark whale seacreature',
    'reptile': 'snake',
    'zoo': 'safari bigcat',
    'nightanimal': 'nocturnal',
    'pet': 'bigpet',
    'instrument': 'stringinstrument percussion',
    'job': 'doctorjob jobdanger jobanimal jobfun joboutside jobhands jobtravel jobkids jobcar jobstress jobpaid jobtitle',
    'vehicle': 'boat',
    'tree': 'deciduous evergreen',
    'spice': 'herbs',
    'dance': 'partnerdance',
    'boardgame': 'familyboardgame',
    'headwear': 'hat',
    'europecity': 'ukcity italycity europecapital',
    'asiacity': 'chinacity indiacity asiacapital',
    'capital': 'europecapital asiacapital africacapital',
    'water': 'lake river sea europeriver usriver',
    'river': 'europeriver usriver',
    'mountain': 'usmountain',
    'island': 'europeisland caribbeanisland asiaisland usisland',
    'breakfast': 'breakfastworld',
    'holiday': 'holidayworld',
    'bodypart': 'organ bone muscle',
    'celebrity': 'firstnamesinger',
    'landmark': 'worldwonders famousbridge tallbuilding castle',
}
# only some of a narrow question's answers fit the broad one ("Mocha" is a cake
# flavor but no dessert)
ONLY = {
    ('dessert', 'cakeflavor'): r'cake|torte|rhum|alaska|yule log|swiss roll',
    ('dessert', 'pie2'): r'^(?!.*(pot|kidney|fish|shepherd|cottage|meat|pork|pizza|frito|bean) ?pie).*(pie|tart|galette|crostata|tatin)',
    ('drink', 'tea'): r'\btea\b',
    ('job', 'doctorjob'): r'^(?!(doctor|dr)\b)',
}
# questions that ask for a first letter get every animal that starts with it
ANIMALS = 'bird birdprey seabird flightless colorfulbird bug insectfly oceananimal fish shark whale seacreature watermammal reptile snake zoo safari rainforestanimal desertanimal arcticanimal australiaanimal nocturnal rodent bigcat farm'
LETTERS = {'animalletterc': 'c', 'animalletterm': 'm', 'animallettert': 't', 'animallettere': 'e', 'animalletterh': 'h'}


def main():
    bank = {p['id']: p for p in json.loads((CONTENT / 'prompts.json').read_text('utf8'))['prompts']}
    clean = lambda s: not re.search(r'[;=~:#]', s)

    def line(a, names_only=lambda s: True):
        parts = [a['name'], *[f'={x}' for x in a.get('aliases', []) if clean(x) and names_only(x)],
                 *[f'~{x}' for x in a.get('typos', []) if clean(x)]]
        return ' '.join(parts)

    out = ['# Written by api/scripts/gen_umbrella.py: do not edit by hand.']
    for broad, narrow in UNDER.items():
        out.append(broad)
        for pid in narrow.split():
            only = ONLY.get((broad, pid))
            for a in bank[pid]['answers']:
                if clean(a['name']) and (not only or re.search(only, a['name'].lower())):
                    out.append('  ' + line(a))
    for pid, letter in LETTERS.items():
        out.append(pid)
        starts = lambda s: s.lower().startswith(letter)
        for kind in ANIMALS.split():
            for a in bank[kind]['answers']:
                if clean(a['name']) and starts(a['name']):
                    out.append('  ' + line(a, starts))
    (CONTENT / 'expand' / '50-umbrellas.txt').write_text('\n'.join(out) + '\n', 'utf8')
    print(f'{len(UNDER) + len(LETTERS)} questions, {len(out)} lines')


if __name__ == '__main__':
    main()
