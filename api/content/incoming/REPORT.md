# New questions: build report

Built by `python3 api/scripts/build_prompts.py` from `api/content/source/*.txt`.

## Totals

- Questions in: 1057
- Questions out: 1057 in 6 files (prompts-001.json, prompts-002.json, prompts-003.json, prompts-004.json, prompts-005.json, prompts-006.json)
- Answers out: 25827 (average 24.4 a question)
- Dropped: 0; flagged for a look: 22

| level | herd | stray | total | share |
|---|---|---|---|---|
| easy | 0 | 0 | 0 | 0% |
| medium | 181 | 195 | 376 | 36% |
| hard | 341 | 340 | 681 | 64% |

## Checks

- PASS JSON is valid UTF-8 and parses (6 files)
- PASS ids are unique and lowercase letters/digits only
- PASS every question has label, level, text, 2-6 broad words and answers
- PASS every question has 8-60 answers
- PASS every count is an integer of at least 1
- PASS no spelling or plural collisions within a question
- PASS no broad word is also an accepted answer
- PASS no blocked words
- PASS every text ends with a period and is under 90 characters
- PASS the game's own checkPrompt() accepts all 1057 questions

## Dropped questions

- none

## Flagged (kept, worth a look)

- `shakespeare` "Love's Labour's Lost": UK spelling "Labour"
- `statem` "Name a U.S. state that starts with M.": about one country (kept: well-known trivia, but check it suits your players)
- `statem` "Name a U.S. state that starts with M.": stray but top 19%, 8 answers
- `staten` "Name a U.S. state that starts with N.": about one country (kept: well-known trivia, but check it suits your players)
- `staten` "Name a U.S. state that starts with N.": stray but top 20%, 8 answers
- `fourletter` "Name a country with a four-letter name.": stray but top 17%, 10 answers
- `doublecountry` "Name a country with a double letter in its name.": stray but top 15%, 10 answers
- `uspresident` "Name any U.S. president.": about one country (kept: well-known trivia, but check it suits your players)
- `usstate` "Name a U.S. state.": about one country (kept: well-known trivia, but check it suits your players)
- `uscity` "Name a big city in the United States.": about one country (kept: well-known trivia, but check it suits your players)
- `bordergermany` "Name a country that borders Germany.": stray but top 18%, 9 answers
- `famouspresident` "Name a famous U.S. president.": about one country (kept: well-known trivia, but check it suits your players)
- `portuguese` "Name a country where Portuguese is spoken.": stray but top 15%, 11 answers
- `acountry` "Name a country that starts with A.": stray but top 16%, 11 answers
- `ncountry` "Name a country that starts with N.": stray but top 18%, 11 answers
- `pcountry` "Name a country that starts with P.": stray but top 15%, 10 answers
- `icountry` "Name a country that starts with I.": stray but top 18%, 9 answers
- `worldcup` "Name a country that has won the men's World Cup.": stray but top 19%, 8 answers
- `statecapital` "Name a U.S. state capital.": about one country (kept: well-known trivia, but check it suits your players)
- `usisland` "Name a famous island in the U.S.": about one country (kept: well-known trivia, but check it suits your players)
- `borderstate` "Name a U.S. state that borders another country.": about one country (kept: well-known trivia, but check it suits your players)
- `coaststate` "Name a U.S. state on the Atlantic coast.": about one country (kept: well-known trivia, but check it suits your players)

## Assumptions

- There were no spreadsheets: the questions and answers were written for this bank, using the 120 questions in `api/content/prompts.json` as the guide for style, answer lists and difficulty.
- No easy questions, by request: the new bank is medium and hard only. The daily planner falls back to the nearest level when a slot has no question, and the bank already has easy ones.
- Counts are estimates from each answer's rank (most popular listed first), not survey data: herd questions start at 30-50 and fall steeply; stray questions start at 14-24 and fall slowly, so the long tail sits at 1-3. A few counts were set by hand where two answers are close.
- New ids avoid every id already in `prompts.json`, and questions that repeat an existing one (same wording, or 60%+ of their combined answers shared) are dropped, so the files can be merged as they are.
- Typos are checked against the macOS word list (`/usr/share/dict/words`); one that is a real word is dropped.

## Clean-up log

- `misspelled`: merged "Definitely" into "Definitely"
- `novowel`: merged "Rhythms" into "Rhythm"
- `allvowels`: merged "Sequoia" into "Sequoia"
- `pre`: dropped broad word "prefix" (accepted for "Prefix")
- `containpen`: merged "Penny" into "Penny"
- `containart`: merged "Article" into "Article"
- `homophone`: kept the top 60 of 73 answers
- `anagramlisten`: merged "Tiles" into "Tile"; merged "Tins" into "Tin"; merged "Inlet" into "Inlets"; merged "Net" into "Nets"; merged "Tie" into "Ties"; merged "Liens" into "Lien"; merged "Lines" into "Line"
- `anagramheart`: merged "Hater" into "Hater"
- `anagramstar`: merged "Rat" into "Rats"; merged "Art" into "Arts"; merged "Arm" into "Arms"; merged "Rates" into "Rate"; merged "Tears" into "Tear"; merged "Mares" into "Mare"; merged "Reams" into "Ream"; merged "Terms" into "Term"; merged "Trams" into "Tram"; merged "Teams" into "Team"; merged "Mates" into "Mate"
- `beforebird`: merged "Thunderbird" into "Thunderbird"
- `beforeroom`: merged "Ballroom" into "Ballroom"
- `gas`: dropped broad word "air" (accepted for "Air")
- `planetmoon`: dropped broad word "moon" (accepted for "The Moon")
- `phobia`: merged "Clowns" into "Clowns"
- `poisonous`: merged "Oleander" into "Oleander"
- `partnerdance`: dropped broad word "ballroom" (accepted for "Ballroom")
- `beatles`: merged "Help!" into "Help"
- `boyband`: merged "Jackson 5" into "The Jackson 5"
- `asianfood`: merged "Japchae" into "Japchae"
- `holidayworld`: merged "Thanksgiving" into "Thanksgiving"
- `animalletterm`: merged "Mallard" into "Mallard"
- `citybyletter`: merged "Birmingham" into "Birmingham"; merged "Bristol" into "Bristol"
- `disneyprincess`: merged "Merida" into "Merida"
- `silentt`: merged "Often" into "Often"
- `cityfood`: merged "Buffalo" into "Buffalo"
- `onvacation`: dropped broad word "souvenir" (accepted for "Souvenirs")
- `wakebaby`: dropped broad word "noise" (accepted for "Noise")
- `vetvisit`: dropped broad word "sick" (accepted for "Sick")
- `teaadd`: dropped broad word "sweetener" (accepted for "Sweetener")
- `museumfamous`: merged "Field Museum" into "Field Museum"
- `endx`: merged "Index" into "Index"
- `japaneseword`: merged "Anime" into "Anime"
- `programming`: merged "C++" into "C"; merged "C#" into "C"
- `candy2`: merged "Twizzlers" into "Twizzlers"
- `festival`: merged "Burning Man" into "Burning Man"; merged "Day of the Dead" into "Day of the Dead"
- `fictionalcity`: merged "Atlantis" into "Atlantis"
- `fictionalcat`: merged "Garfield" into "Garfield"
- `afterhot`: merged "Hot sauce" into "Hot sauce"
- `ingword`: merged "Pudding" into "Pudding"
- `threeletter`: kept the top 60 of 64 answers
- `palindrometwo`: merged "Parts" into "Part"
- `pizzaplace`: dropped broad word "party" (accepted for "Birthday party")
- `morningsound`: dropped broad word "noise" (accepted for "Noise")
- `nightwake`: dropped broad word "noise" (accepted for "Noise")
- `procrastinate`: dropped broad word "chores" (accepted for "Cleaning")
- `snore`: dropped broad word "noise" (accepted for "Noise")
- `waitroom`: dropped broad word "wait" (accepted for "Wait")
- `saying`: merged "Ow" into "Ouch"
- `nomoney`: dropped broad word "budget" (accepted for "Budget")
- `morningpaper`: dropped broad word "text" (accepted for "Text messages")
- `footballgame`: dropped broad word "cheer" (accepted for "Cheer")
- `mint`: dropped broad word "mint" (accepted for "Mints")
- `bigcity`: dropped broad word "people" (accepted for "People")
- `luggage`: dropped broad word "clothes" (accepted for "Clothes")
- `monday`: dropped broad word "work" (accepted for "Work")
- `gymreason`: dropped broad word "health" (accepted for "Health")
- `carnoise`: dropped broad word "alarm" (accepted for "Car alarm")
- `parentslove`: dropped broad word "kids" (accepted for "Their kids")
- `shortcut`: dropped broad word "wait" (accepted for "Wait")
- `bigday`: dropped broad word "celebrate" (accepted for "Celebrate")
- `sweet`: dropped broad word "candy" (accepted for "Candy")
- `boxin`: dropped broad word "package" (accepted for "Packages")
- `jar`: merged "Fireflies" into "Fireflies"
- `tube`: merged "Tennis balls" into "Tennis balls"
- `roll`: merged "Toilet paper" into "Toilet paper"
- `stack`: merged "Bricks" into "Bricks"
- `hang`: merged "Calendar" into "Calendar"
- `shine`: dropped broad word "light" (accepted for "Light")
- `open`: merged "Apps" into "App"
- `crack`: merged "Whip" into "Whip"
- `clear`: merged "Glasses" into "Glass"
- `sneakmovie`: dropped broad word "snack" (accepted for "Snacks")
- `hospitalwait`: dropped broad word "wait" (accepted for "Wait")
- `doublee`: merged "Coffee" into "Coffee"
- `rhymeday`: merged "Bouquet" into "Bouquet"
- `rhymelight`: merged "Bite" into "Bite"
- `rhymering`: merged "Bring" into "Bring"
- `palindrome`: merged "Racecars" into "Racecar"
- `babyanimal`: merged "Calf" into "Calf"; merged "Kitten" into "Kitten"
- `candybar`: merged "Twix" into "Twix"
- `christmasmovie`: dropped broad word "holiday" (accepted for "The Holiday")
- `watersport`: dropped broad word "swimming" (accepted for "Swimming")
- `percussion`: dropped broad word "drum" (accepted for "Drums")
- `italianfood`: merged "Lasagna" into "Lasagna"
- `hidefrom`: dropped broad word "mess" (accepted for "Mess")
- `worstpart`: dropped broad word "pain" (accepted for "Pain")
- `overstay`: dropped broad word "mess" (accepted for "Mess")
- `marry`: dropped broad word "love" (accepted for "Love")
- `forgetbirthday`: merged "Wallet" into "Wallet"
- `garagekeep`: dropped broad word "junk" (accepted for "Junk")
- `anniversaryday`: dropped broad word "celebrate" (accepted for "Celebrate")
- `amusement`: dropped broad word "toy" (accepted for "Toy")
- `wizard`: dropped broad word "magic" (accepted for "Magic")
- `heroitems`: dropped broad word "costume" (accepted for "Costume")
- `arctic`: dropped broad word "snow" (accepted for "Snow")
- `desertthing`: dropped broad word "sand" (accepted for "Sand")
- `pharmacy`: dropped broad word "medicine" (accepted for "Medicine")
- `hardware`: dropped broad word "tools" (accepted for "Tools")
- `gasstation`: dropped broad word "snacks" (accepted for "Snacks")
- `broken`: merged "Glasses" into "Glass"
- `tobring`: dropped broad word "gift" (accepted for "Gift")
- `firstdayschool`: dropped broad word "supplies" (accepted for "Supplies")
- `scandinaviacity`: merged "Kiruna" into "Kiruna"
- `usriver`: merged "Missouri" into "Missouri"
