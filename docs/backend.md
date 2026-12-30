# Herd or Stray: how the backend works

This guide is for maintaining the backend and explaining it. Every section
links to the code. Line numbers can drift, but function names stay the same.

---

## 1. The 30-second version

- **Express 5** API (Node 22) in front of a **Postgres 17** database, all in Docker Compose.
- The browser never sees answer lists. It sends a guess, and the **server**
  decides whether it counts, how many points it's worth, and whether time ran out.
- Answers are matched by a **pure, rule-based matcher** (no AI): exact name →
  other names → plurals → known typos → "too broad" → "a kind of" → near-miss spelling.
- **Scores are popularity.** A daily is 3 cards, each one question asked
  twice: the Herd side rewards common answers, then the card flips and the Stray
  side rewards rare ones. Every answer scores 0, 30, 60, 90 or 120. Counts start from hand-written guesses in
  `prompts.json` and grow with every Herd answer.
- **The daily runs on a minute timer.** At midnight (New York time) yesterday
  closes, today's counts are frozen, and the day goes live.
- **No accounts.** A player is a random ID kept in the browser's localStorage.

```
Browser (React, :5173)
   │  fetch('/api/...')  + header  x-player-id: <random id>
   ▼
Vite dev server ── proxies /api ──► Express API (:3000 in Docker, :3001 on your Mac)
                                     │  helmet · rate limits · 10 KB body cap
                                     │  routes.js → service.js / unlimited.js
                                     ▼
                                   Postgres (:5432)
```

---

## 2. Where everything lives

| File | What it does |
| --- | --- |
| [api/src/index.js](../api/src/index.js) | Starts Express. Applies security middleware, mounts routes, runs migrations, starts the minute timer. |
| [api/src/security.js](../api/src/security.js) | Helmet headers, rate limits, `trust proxy`, the JSON 404, the error handler. |
| [api/src/db.js](../api/src/db.js) | Postgres connection pool plus `withTx()`, which wraps a function in BEGIN/COMMIT/ROLLBACK. |
| [api/src/schema.sql](../api/src/schema.sql) | Every table. Runs on each start (`CREATE TABLE IF NOT EXISTS`, `ALTER … IF NOT EXISTS`). |
| [api/src/setup.js](../api/src/setup.js) | `migrate()` runs the schema; `autoload()` loads `prompts.json` when `DAILY_AUTOLOAD=1`. |
| [api/src/daily/routes.js](../api/src/daily/routes.js) | URL → function. Validates every input (player ID, day, position, name, round). |
| [api/src/daily/service.js](../api/src/daily/service.js) | The daily game: `tick` (publish/close), `state`, `start`, `open`, `answer`. |
| [api/src/daily/unlimited.js](../api/src/daily/unlimited.js) | Unlimited mode: `newRound`, `unlimitedState`, `unlimitedOpen`, `unlimitedAnswer`. |
| [api/src/daily/text.js](../api/src/daily/text.js) | **Answer checking**: `normalize`, `singular`, `makeMatcher`, `kindOf`, `closest`, `distance`, `slack`. Pure functions, no database. |
| [api/src/daily/learn.js](../api/src/daily/learn.js) | **Learns new answers** from what players type (hourly). |
| [api/src/daily/guess.js](../api/src/daily/guess.js) | Loads a prompt's spellings and broad terms from the DB and runs the matcher. |
| [api/src/daily/scoring.js](../api/src/daily/scoring.js) | `judge()` (30 to 120 points), `score()` (friends mode's 1–100 bonus) and `outcome()` (which animation plays). |
| [api/src/daily/content.js](../api/src/daily/content.js) | Reads the prompt bank, checks it, syncs it to the DB, picks each day's 3 prompts. |
| [api/src/daily/cards.js](../api/src/daily/cards.js) | Pairs a day's 6 questions into 3 two-sided cards, and picks the answers shown after each. |
| [api/src/daily/themes.js](../api/src/daily/themes.js) | Each weekday's theme, and which prompts work both ways. |
| [api/src/daily/clock.js](../api/src/daily/clock.js) | "What day is it" in `DAILY_TZ` (America/New_York). |
| [api/src/daily/privacy.js](../api/src/daily/privacy.js) | "Delete my data". |
| [api/src/feedback/spam.js](../api/src/feedback/spam.js) | The feedback spam filter (pure, tested in `api/test/feedback.test.js`). |
| [api/src/feedback/feedback.js](../api/src/feedback/feedback.js) | Saves feedback, applies the limits, forwards good messages to GitHub Actions. |
| [.github/workflows/feedback.yml](../.github/workflows/feedback.yml) | Turns each forwarded message into a GitHub issue. |
| [api/scripts/daily.js](../api/scripts/daily.js) | The `npm run daily -- …` admin commands. |
| [api/content/prompts.json](../api/content/prompts.json) | **The question bank**: prompts with answers, other names, typos, starting counts. |
| [api/content/retired.txt](../api/content/retired.txt) | Prompts that are no longer asked: opinions, and ones almost anything could answer. Only factual ones are left (an answer can be looked up). Delete a line to bring one back. |
| [api/content/blocked-words.txt](../api/content/blocked-words.txt) | Words that may never appear in a prompt or answer. |
| [api/test/daily.test.js](../api/test/daily.test.js) | Unit tests (matcher, scoring, picker, content checks). |
| [api/src/weather/weather.js](../api/src/weather/weather.js) | The weather at the Cliffs of Moher, from Open-Meteo, kept for 15 minutes and shared by everyone. Tested in `api/test/weather.test.js`. |
| [web/src/daily/api.js](../web/src/daily/api.js) | The browser side: every API call, player ID, saved round. |
| [compose.yaml](../compose.yaml) | The three containers and their settings. |

---

## 3. Every endpoint

All are under `/api`. The player ID goes in the **`x-player-id` header**
(8–64 letters, digits, `_` or `-`). POST bodies are JSON, at most 10 KB.

| Method & path | Body / query | Does |
| --- | --- | --- |
| `GET /api/health` | – | `{ok, db}`; checks the DB with `SELECT 1`. |
| `GET /api/weather` | – | `{weather: {sky, amount, wind, kmh, temp}}`, or `{weather: null}` if it can't be had (the game shows a fair day). |
| `GET /api/daily` | `?day=` (preview only) | Today's daily for this player: each question's state, and the result of any answered question. Never the answers. |
| `POST /api/daily/start` | `{name}` | Creates the player's play for today, saves their name, and shuffles question order. |
| `POST /api/daily/open` | `{position}` | Starts the timer for question 1–5 (`opened_at`) and returns the prompt text. |
| `POST /api/daily/answer` | `{position, text}` | Checks the guess → `retry` / `suggest` / `locked` (see §6). |
| `GET /api/unlimited` | `?round=` | State of an Unlimited round. |
| `POST /api/unlimited/new` | `{timeLimitMs}` | New 5-question round (10/15/20/30/45/60 s timer). |
| `POST /api/unlimited/open` | `{round, position}` | Starts a question's timer. |
| `POST /api/unlimited/answer` | `{round, position, text}` | Same as the daily answer. |
| `POST /api/player/delete` | – | Deletes everything stored under the player's ID (plays, rounds, feedback). |
| `POST /api/feedback` | `{kind, message, website, elapsedMs}` | Feedback form. Always answers `{ok:true}` for spam, so bots learn nothing. |

Errors are always JSON `{error: "…"}`: 400 bad input, 403 previews off,
404 unknown path or question, 409 out of order (e.g. answering before opening),
429 rate-limited, 500 generic "Something went wrong" (details only in the server log).

Try it:

```bash
curl -s localhost:3001/api/health
curl -s -H 'x-player-id: mytest00001' localhost:3001/api/daily | jq
```

---

## 4. The data: tables and what they hold

Defined in [api/src/schema.sql](../api/src/schema.sql).

**Content (from `prompts.json`)**

| Table | Holds |
| --- | --- |
| `prompts` | id (e.g. `farm`), text, label (`herd`/`stray`), level (`easy`/`medium`/`hard`). |
| `answers` | One row per accepted answer: `prompt_id`, `name`, **`count`** (how many people said it; this drives scoring), `source`. |
| `answer_spellings` | Every accepted spelling → answer. `kind` is `name`, `alias` (other name), `typo`, or `ai` (old referee spellings, kept). Spellings are stored already normalized. |
| `broad_terms` | Guesses that are too vague for a prompt (e.g. "animal"). |

**Daily schedule**

| Table | Holds |
| --- | --- |
| `dailies` | One row per day: `status` = `scheduled` → `live` → `closed`. |
| `daily_prompts` | The 6 questions of a day (position, label): 3 prompts, each once as Herd and once as Stray. |
| `daily_counts` | **Frozen copy** of `answers.count` taken when the day went live, so everyone that day is scored against the same numbers. |

**Player data (personal)**

| Table | Holds |
| --- | --- |
| `plays` | One per player per day: `player_id`, `player_name`, `preview`, `question_order`. |
| `play_answers` | Each daily question: `opened_at`, `locked_at`, `answer_id`, raw `input`, `share`, `points`, `timed_out`, and **`tries`**: every guess typed on it (up to 20). |
| `misses` | Every guess that wasn't accepted (`not_listed` or `too_broad`), with the raw and normalized text. **This is how you find answers to add.** |
| `unlimited_rounds` | One per Unlimited round: `player_id`, `time_limit_ms`. |
| `unlimited_questions` | The 6 questions of a round, same columns as `play_answers` (including `tries`). |
| `feedback` | Messages from the form: `kind`, `message`, `status` (`pending` → `sent`, or `held` / `spam`), `reason`, `player_id` (never sent on). |
| `judgements` | Left over from the removed AI referee; empty. |

Deleting a `plays` row cascades to its `play_answers` and `misses`; deleting an
`unlimited_rounds` row cascades to its `unlimited_questions`.

---

## 5. Viewing the stored data

The DB is in a Docker volume (`db-data`). On disk it's inside Docker's VM, so
you look at it through Postgres, not files.

**Terminal (psql):**

```bash
docker compose exec db psql -U herd          # then \dt to list tables, \d answers to describe one, \q to quit
```

**GUI client** (TablePlus, Postico, DBeaver, pgAdmin): host `localhost`,
port `5432`, user `herd`, password `herd`, database `herd`. (The port is bound
to 127.0.0.1, so only your Mac can connect.)

**Useful queries:**

```sql
-- today's schedule
SELECT d.day, d.status, dp.position, dp.prompt_id, dp.label
FROM dailies d JOIN daily_prompts dp USING (day) WHERE d.day = CURRENT_DATE ORDER BY position;

-- who played today and how they did
SELECT p.player_name, sum(pa.points) AS total, count(*) FILTER (WHERE pa.timed_out) AS timeouts
FROM plays p JOIN play_answers pa ON pa.play_id = p.id
WHERE p.day = CURRENT_DATE AND NOT p.preview GROUP BY p.id ORDER BY total DESC;

-- answers for one prompt, most popular first
SELECT name, count FROM answers WHERE prompt_id = 'farm' ORDER BY count DESC;

-- most common rejected guesses (candidates to add to prompts.json)
SELECT prompt_id, normalized, reason, count(*) FROM misses
GROUP BY 1, 2, 3 ORDER BY count(*) DESC LIMIT 30;

-- Unlimited activity in the last day
SELECT count(*) AS rounds, count(DISTINCT player_id) AS players
FROM unlimited_rounds WHERE created_at > now() - interval '1 day';
```

Or use the built-in report: `docker compose exec -T api npm run daily -- report`.

**Backups:** `docker compose exec -T db pg_dump -U herd herd > backup.sql`.
Restore with `docker compose exec -T db psql -U herd herd < backup.sql`.

---

## 6. How a guess is checked (the core of the game)

### 6.1 The path of one answer

1. The browser POSTs `{position, text}` to `/api/daily/answer`.
2. [routes.js](../api/src/daily/routes.js) `input()` validates the player ID, position and day.
3. [service.js](../api/src/daily/service.js) `answer()`:
   - notes the time it received the guess, and cuts the text to 80 characters
   - finds the question's prompt, then calls `resolveGuess(promptId, text)` in [guess.js](../api/src/daily/guess.js)
   - `resolveGuess` loads that prompt's `answer_spellings` and `broad_terms` and runs `makeMatcher(...)(text)` from [text.js](../api/src/daily/text.js)
4. In a transaction (row locked with `FOR UPDATE`, so double-clicks can't score twice):
   - **Already locked?** Returns the same result again.
   - **Too slow?** If more than 20 s + 1.5 s grace has passed since `opened_at`, it locks at 0 points (`timed_out`). The server's clock is what counts, not the browser's.
   - **Empty** → `retry`.
   - **Not listed / too broad** → saves a row in `misses` and returns `retry` with the reason and the time left.
   - **A spelling fix or close guess** (`via` is in `SUGGEST_VIA`) → `suggest` with the listed name ("Did you mean → Beet?"). The browser fills the box; pressing Go again sends the exact name, which matches as `exact`.
   - **A match** → scores it (§7), saves it, returns `locked`.

Unlimited ([unlimited.js](../api/src/daily/unlimited.js) `unlimitedAnswer`) works the
same way, but scores against live counts and adds the vote straight away (§8).

### 6.2 Normalizing ("spell-cleaning") — `normalize()` in text.js

Both the player's guess and every listed spelling go through the same cleaning:

| Step | Example |
| --- | --- |
| Unicode NFKD, then strip accents | `Crème` → `creme` |
| lower case | `Cow` → `cow` |
| `&` → "and" | `mac & cheese` → `mac and cheese` |
| drop apostrophes | `Noah's` → `noahs` |
| anything not a–z/0–9 → a space; trim | `ice-cream!` → `ice cream` |
| drop a leading a / an / the / some | `a cow` → `cow` |

`singular()` then makes a rough singular of the **last word**: `fries` → `fry`,
`boxes` → `box`, `cows` → `cow` (but not `glass`, `bus`, `iris`). It doesn't have
to be correct English, only consistent, because both sides go through it.

### 6.3 The matching order — `makeMatcher()` in text.js

First hit wins:

| # | Check | Source | Result |
| --- | --- | --- | --- |
| 1 | exact name | `kind = 'name'` | match, `via: 'exact'` |
| 2 | other name | `kind = 'alias'` (e.g. "kitty" → Cat) | match, `alias` |
| 3 | plural/singular of a name or alias | `singular()` on both sides | match, `plural` |
| 4 | known typo | `kind = 'typo'` in prompts.json | **suggest**, `typo` |
| 5 | old referee spelling | `kind = 'ai'` | **suggest**, `ai` |
| 6 | too broad | `broad_terms` | `too_broad` (retry) |
| 7 | a kind of a listed answer | `kindOf()` | **suggest**, `general` |
| 8 | near-miss spelling | `closest()` then `closestTail()` | **suggest**, `fuzzy` |
| 9 | sounds the same, or run together ("zues", "vango", "bobafet") | `soundsLike()` | **suggest**, `fuzzy` |
| – | nothing | | `not_listed` (retry) |

### 6.4 "A kind of" — `kindOf()`

Looks at the guess's **last words**: "monarch butterfly" ends in the listed
"butterfly", so it suggests Butterfly. It tries the longest ending first, so
"mint chocolate chip" finds "chocolate chip" before "chip". Two guards:

- `NOT_A_KIND`: names whose last word is a different thing ("hot dog" is not a dog, "sea lion" is not a lion).
- `NOT_REAL`: words that make it not the real thing ("toy car", "gummy bear").

### 6.5 Closeness of words — `distance()`, `slack()`, `closest()`

- **`distance(a, b)`** is the edit distance (Damerau–Levenshtein, optimal string
  alignment). It counts the inserts, deletes, swaps of one letter, and swaps of two
  neighbouring letters needed to turn one word into the other:
  `brocolli` → `broccoli` = 2, `cwo` → `cow` = 1. It stops early once every
  path is already over the limit, so it stays fast.
- **`slack(text)`** is how many edits are allowed: **0** under 6 letters (one
  letter turns "beans" into "jeans"), **1** from 6 letters, **2** from 10.
- **`closest(guess, spellings)`** compares the guess with every listed spelling
  that **starts with the same letter** (people rarely mistype the first letter).
  It returns an answer only if **exactly one** answer is nearest; a tie gives nothing.
- **`closestTail()`** tries the same on the last word only, so "monarch buterfly" → Butterfly.

Every fuzzy hit is a **suggestion**, never an automatic accept, so the player
confirms it.

### 6.6 Where to change matching

- Add accepted spellings in `prompts.json` (`aliases`, `typos`). This is the safest fix.
- Add many answers at once in `api/content/expand/*.txt`, then run
  `python3 api/scripts/gen_umbrella.py && python3 api/scripts/expand_bank.py`. The
  first shares narrow lists with the broad question above them (every "bird of
  prey" is also "a bird"; the pairs are in `UNDER`), the second merges and checks.
- Say which questions share answers in [shared.txt](../api/content/shared.txt)
  (`bird < birdprey` puts every bird of prey on the bird list; `= a b c` shares other names).
- Pull whole lists from Wikidata: describe the list in [wikidata.json](../api/content/wikidata.json),
  then run `python3 api/scripts/wikidata.py && python3 api/scripts/expand_bank.py`.
  Read what it pulled first: Wikidata files coffee under "emotion".
- New questions go in `api/content/source/30-*.txt` and up; `expand_bank.py` adds them.
- Change the rules in [text.js](../api/src/daily/text.js) and add a test in
  [daily.test.js](../api/test/daily.test.js). Run `docker compose exec -T api npm test`.
- To try party mode alone, host a game and run `docker compose exec api npm run bots -- CODE`
  ([bots.js](../api/scripts/bots.js)): three pretend friends join and play.

---

## 6.7 Learning new answers — learn.js

Each guess is appended to that question's `tries` array (in `answer()` and
`unlimitedAnswer()`). Every hour, `learnAnswers()`:

1. Collects all tries from the last 90 days (excluding preview plays) and runs each through the matcher.
2. Keeps only `not_listed` guesses, cleaned with `normalize()` + `singular()`, and skips anything over 4 words or containing a blocked word.
3. **Fixes the spelling by grouping:** `clusterGuesses()` sorts the spellings by how many players typed them. Each spelling joins a more popular one if it's within `slack()` edits and starts with the same letter (the matcher's own rules). "pengiun" joins "penguin"; short words like "owl" and "own" never merge.
4. **Weights it like the current system:** a group tried by `LEARN.minPlayers` (3) different players becomes a new answer with `count = players × LEARN.tryWeight` (1). That's the same as if each had locked it in, so it scores and grows like any other answer.
5. The most common spelling is the name (`displayName()`). It's saved as kind `learned`; the other spellings become `learned_typo` and get "Did you mean …?".

It's tunable in `LEARN` at the top of learn.js. Run it now, or preview it:
`docker compose exec -T api npm run daily -- learn --dry` (or without `--dry` to add).

Review and undo:
```sql
SELECT prompt_id, name, count FROM answers WHERE source = 'learned' ORDER BY id DESC;
-- to remove one nobody has locked in yet (spellings go with it):
DELETE FROM answers WHERE id = … AND source = 'learned';
```
To keep a learned answer permanently, add it to `prompts.json`. It becomes a bank answer and keeps its count.

**Refused guesses on the stats page** ([review.js](../api/src/ops/review.js)).
Learning needs several trusted players to agree, so `/api/stats` also lists what
was refused in the last 90 days, most refused first, for you to decide on:
*Accept* (a new answer, stored like a learned one but with no `learned_players`),
*Same as…* (another name for a listed answer) or *No* (goes in `unlearned`, so it
isn't listed or learned again). Each can be undone while the page is open. They
count right away and survive a reload of `prompts.json`; `unlearn` removes an
accepted one later. Requests that change something must be JSON, so another site
can't send them with your saved password.

**The live check** ([lookup.js](../api/src/daily/lookup.js)). For questions in
`wikidata.json`, a guess that isn't on the list is looked up on Wikidata while
the player waits (2.5 seconds at most). If something with exactly that name is
the right sort of thing, it becomes an answer with a count of 1. Each guess is
checked once per question; the verdict is kept in `judgements`. If Wikidata is
slow, down or says to wait, the guess is just "not on the list". Only the guess
is sent. `ANSWER_LOOKUP=0` turns it off.

**Why guesses are refused** ([rejects.js](../api/src/ops/rejects.js)).
`npm run daily -- rejects 200 --check` sorts the most refused guesses into piles
(another name, a typo, missing, too broad, wrong). The number to watch is the
share of *good* guesses refused, per question: it's on `/api/stats` and in the
Discord report.

**Risk:** player IDs are free to make, so a script could teach the game a junk answer. The blocked-word list and the 3-player minimum help. Raise `minPlayers` once traffic grows.

## 6.8 Coming back: streaks, ranks and the day's job

- **Streak** ([streak.js](../api/src/daily/streak.js), the same rules in `web/src/daily/streak.js`
  for the title screen): days in a row with a daily. The sheepdog covers one missed day in any 7.
- **Rank** (`web/src/daily/ranks.js`), **the day's job** (`jobs.js`) and the **flock**
  (`collection.js`) are only on the player's device and never change a score. Each rank adds
  something to the title screen's meadow (`web/src/scene/farm.js`, drawn in `farmArt.js`).

## 7. Scoring — `judge()` in scoring.js

An answer's points come from where it ranks among everyone's answers to the prompt:

| Points | Herd | Stray |
| --- | --- | --- |
| 120 | #1 | tied for the fewest, or past #25 |
| 90 | #2 or #3 | #7 to #25 |
| 60 | #4 to #10 | #4 to #6 |
| 30 | anything else | the top 3 |
| 0 | time ran out | time ran out |

- The **daily** uses `daily_counts` (frozen when the day went live), so a score
  never changes during the day and everyone plays against the same numbers. An
  answer added to the bank after the freeze uses its live count.
- `share = count / total` is also returned: it moves the scene and the share text.
- `outcome()` picks the animation (90+ and 30 are the cut-offs).
- The maximum total is 720 (6 x `MAX_POINTS`).
- Friends mode uses the same points, with one twist a side (`scoreRound()` in
  friends/scoring.js): on the Herd side matching a friend is +30 (120 at most), on
  the Stray side it's a clash, worth only 30. The last card is golden: its points
  count double. A game is 3, 4 or 6 cards, each played both ways; the leaderboard
  comes after each card, and so may the wolf (safe with an answer worth 90+,
  otherwise -30% to the nearest 30). Only Herd answers and likes feed the counts.
- `state()` also returns `beat`: the share of the day's other finished plays your
  total beats (null until 5 others have finished).
- The sheep and badge collection, the week's stamps and Unlimited's best night live only in
  the browser (web/src/daily/collection.js, best.js).

---

## 8. The daily lifecycle — `tick()` in service.js

`startScheduler()` runs `tick()` at start and every minute:

1. **Plan.** `planDays()` ([content.js](../api/src/daily/content.js)) keeps today
   plus the next 7 days scheduled. `pickFor()` chooses 3 prompts
   (easy, medium, hard) from the weekday's theme that work both ways. It prefers
   prompts that haven't run in 90 days, and skips two that are too alike.
   Prompts that fail their checks are skipped.
2. **Close.** Any day that is still `live` but in the past: each non-preview
   Herd answer is added to `answers.count`, and the status becomes `closed`. **This
   is how the daily "learns".**
3. **Publish.** If today is `scheduled`, the current counts are copied into
   `daily_counts` and the status becomes `live`.

Every step runs in a transaction with `FOR UPDATE`, so two servers ticking at
once can't double-count.

**Per player:** `start` makes a `plays` row and a **shuffled question order**
(`crypto.randomInt`), so friends can't pass answers along in the same order.
`open` stamps `opened_at`; the timer runs from then.

**Previews:** `?day=2026-12-20` lets you play a future day, but only when
`DAILY_PREVIEW=1`. Preview plays don't count and their misses aren't saved.

## 9. Unlimited mode — unlimited.js

- `newRound` picks 3 prompts (6 questions) with the same easy-to-hard shape. It avoids today's
  daily prompts and the ones this player saw recently. Each player may start at
  most **60 rounds an hour**.
- It scores against **live** counts and adds **+1 to a chosen Herd answer at once**,
  but only the **first time a player answers that prompt**. Replaying a prompt
  doesn't add a second vote.

---

## 10. Adding and editing content

Each prompt in [api/content/prompts.json](../api/content/prompts.json) looks like this:

```json
{
  "id": "farm",                     // never change once it has run
  "text": "Name a farm animal",
  "label": "herd",                  // herd = say what others say, stray = be different
  "level": "easy",                  // easy | medium | hard
  "broad": ["animal"],              // too vague: "be more specific"
  "answers": [
    { "name": "Cow", "count": 31, "aliases": ["cattle"], "typos": ["cwo"] }
  ]
}
```

Then:

```bash
docker compose exec -T api npm run daily -- check        # catches clashes, blocked words, missing fields
docker compose restart api                               # with DAILY_AUTOLOAD=1 this loads the file
# or: docker compose exec -T api npm run daily -- sync
docker compose exec -T api npm run daily -- plan --redo  # re-pick days that aren't live yet
docker compose exec -T api npm run daily -- show 2026-12-18
docker compose exec -T api npm run daily -- report       # yesterday's misses and timeouts
```

`sync` keeps the counts players have added. A starting count only applies to a
**new** answer. To reset a count, use SQL: `UPDATE answers SET count = … WHERE …`.

---

## 11. Privacy and "Delete my data"

- Stored: the name typed in, the random player ID, answers and guesses with
  timestamps. **No** email, password, IP address (only kept briefly in memory
  for rate limits), or tracking.
- `POST /api/player/delete` ([privacy.js](../api/src/daily/privacy.js)) deletes
  the player's `plays` (which cascades to answers and misses) and `unlimited_rounds`
  (which cascades to questions). Votes already added to `answers.count` stay as
  anonymous numbers. The browser then clears its localStorage.
- The notice the player sees is [web/src/privacy/Privacy.jsx](../web/src/privacy/Privacy.jsx).
  If you change what's stored, update it (and `UPDATED`).

---

## 11b. Feedback form → GitHub Actions

1. The form (web/src/feedback/Feedback.jsx) posts to `/api/feedback`.
2. `spamCheck()` sorts each message:
   - **spam:** the hidden "website" field was filled in, it was sent within 3 seconds of opening, it has 2 or more links, it has 10 or more of the same character in a row, a word is over 40 letters, or it's mostly symbols. A repeat of a message from the last 7 days is also spam.
   - **held:** it has one link or a blocked word. Kept for you to read, never forwarded.
   - **pending:** everything else.
3. Limits: 10 per hour per IP, 5 per day per player.
4. Pending messages go to GitHub as a `repository_dispatch` event, sending only `{id, kind, message}`. The workflow opens an issue labelled `feedback`. Unsent messages are retried every minute, up to 5 tries. Spam is deleted after 90 days.

**Setup** (once):
1. Choose the repo. **Issues and Actions logs on a public repo are public.** To keep feedback private, create a private repo (e.g. `herd-or-stray-feedback`) and copy `.github/workflows/feedback.yml` into it.
2. Create a fine-grained token: GitHub → Settings → Developer settings → Fine-grained tokens. Give it access to **only that repo**, with the permission **Contents: Read and write**, and set an expiry date.
3. Create a `.env` file next to `compose.yaml` (it's git-ignored):
   ```
   GITHUB_FEEDBACK_REPO=yourname/herd-or-stray-feedback
   GITHUB_FEEDBACK_TOKEN=github_pat_...
   ```
4. Run `docker compose up -d api`. Any waiting feedback is sent within a minute.

Read held messages and spam:
`SELECT id, status, reason, kind, message FROM feedback WHERE status IN ('held','spam') ORDER BY id DESC;`
To forward a held message by hand: `UPDATE feedback SET status = 'pending' WHERE id = …;`

## 12. Security

### 12.1 What's in place

| Protection | Where | Why |
| --- | --- | --- |
| Server decides everything (answers, timing, scores); answer lists never sent | service.js, unlimited.js | The client can't cheat by reading or editing data |
| Every input validated (player ID regex, day format, position 1–5, round number, name filter, guess ≤ 80 chars) | routes.js `input()` | Rejects junk before it reaches the database |
| **Parameterized SQL** everywhere (`$1, $2`) | all queries | No SQL injection |
| Transactions with row locks (`FOR UPDATE`) | `withTx` | No double-scoring, race-safe closes |
| Timer checked on the server (+1.5 s grace) | `answer()`, `expireLate` | Can't pause the clock in the browser |
| Shuffled question order per player | `start()` | Harder to share answers |
| **Helmet** security headers (`nosniff`, no framing, CSP `default-src 'none'`, HSTS, `Referrer-Policy: no-referrer`) | security.js | Standard browser protections |
| `X-Powered-By` removed | index.js | Don't advertise the stack |
| **Rate limits** per IP: 240 req/min overall, 60 guesses/min, 120 new rounds/hour, 5 deletes/15 min, plus 60 Unlimited rounds/hour per player | security.js, unlimited.js | Stops scripts and floods (OWASP API4) |
| 10 KB JSON body cap | index.js | No huge-payload attacks |
| Generic errors, JSON 404, no stack traces | security.js | Don't leak internals |
| Health check doesn't leak DB errors | index.js | Same |
| Player ID sent in a header, not the URL | web/src/daily/api.js | URLs end up in logs and browser history |
| One Unlimited vote per player per prompt | unlimited.js | A player can't stuff the counts by replaying |
| `trust proxy` set to an exact hop count (`TRUST_PROXY`) | security.js, compose.yaml | Rate limits see the real IP, and it can't be spoofed with `X-Forwarded-For` |
| DB and API ports bound to 127.0.0.1 | compose.yaml | Others on your Wi-Fi can't reach Postgres with `herd/herd` |
| No third-party data sharing; AI SDK removed | package.json | Smaller attack surface, simpler privacy |
| `npm audit`: 0 known vulnerabilities | api and web | |

### 12.2 OWASP API Security Top 10 (2023) — how this API measures up

| Risk | Status |
| --- | --- |
| API1 Broken Object Level Authorization | Every query is scoped by `player_id` (e.g. `findRound` needs both the round ID and the player ID). **Limit:** the player ID *is* the credential. It's random 128-bit, but anyone who has it can act as that player. |
| API2 Broken Authentication | No accounts. Fine for an anonymous game; add real auth before adding anything valuable (leaderboards, prizes, friends). |
| API3 Object Property Level Authorization | Replies are built field by field; no raw rows or answer lists are returned. |
| API4 Unrestricted Resource Consumption | Rate limits, body cap, round cap, guess length cap. |
| API5 Function Level Authorization | No admin endpoints over HTTP; admin is the CLI inside the container. Keep it that way. |
| API6 Sensitive Business Flows | Count stuffing: limited by one vote per player per prompt and by rate limits. **Limit:** a script can mint new player IDs. See 12.3. |
| API7 SSRF | The server makes no outgoing requests. |
| API8 Security Misconfiguration | Headers, generic errors, ports locked down. Dev settings remain (see 12.3). |
| API9 Improper Inventory Management | Small API, documented above. Remove anything unused. |
| API10 Unsafe Consumption of APIs | No third-party APIs. |

### 12.3 Known risks and what to do before going public

The current setup is a **development** setup. Before real users:

1. **Turn off `DAILY_PREVIEW`.** Anyone can currently see future dailies with `?day=`.
2. **Don't serve the dev servers.** Build the web app (`npm run build`) and serve
   the static files from a CDN or host. Run the API with `npm start` (not
   `--watch`), with `NODE_ENV=production`, as a **non-root** user (`USER node` in the Dockerfile).
3. **HTTPS only.** Hosts like Render, Fly.io, Railway, Vercel and Cloudflare do this for you.
4. **Real secrets.** Use a long random DB password from the host's secret
   manager. Never commit it. `herd/herd` is for local use only.
5. **A least-privilege DB role.** The app needs SELECT/INSERT/UPDATE/DELETE on
   its tables, not ownership or superuser. Run migrations with a separate role.
6. **The database is never public.** Use a private network or TLS (`sslmode=require`), and IP allow-lists if offered.
7. **Backups and monitoring.** Daily automated backups (managed hosts include
   them), log errors, and alert on 5xx and 429 spikes.
8. **`TRUST_PROXY`** must equal the real number of proxies in front of the API.
   If it's too high, players can fake their IP; if it's too low, everyone shares one rate limit.
9. **Bot resistance for count stuffing.** Today a determined script can make new
   player IDs (each ID gets one vote per daily question and one per Unlimited
   prompt). Options, cheapest first: only count votes from players who finish a
   whole daily or round; cap new player IDs per IP per day; add
   Cloudflare Turnstile (free) on Start; or add accounts later.
10. **Names.** These are only shown to the player now. If a leaderboard is added,
    run names through the blocked-word list and cap them per IP.
11. **CORS.** If the web app and API end up on different domains, allow only
    your web origin (the `cors` package with an explicit `origin`). Never use `*`.
12. **Keep dependencies patched.** Run `npm audit` and turn on Dependabot on GitHub.
13. **The web port** (5173) is still open to your LAN so you can test on your
    phone. That's fine at home; don't run it like that on public Wi-Fi.

---

## 13. Which database for production?

The app uses **plain Postgres** through its own API, with no vendor-specific
features, so any managed Postgres works. Moving is just a new `DATABASE_URL`
plus a `pg_dump`/restore.

| Option | Good for | Cost (approx., late 2026) | Notes |
| --- | --- | --- | --- |
| **Neon** | Cheapest at low/bursty traffic; scales to zero | Free tier; paid ~$0.11 per compute-hour + ~$0.35/GB | Branching is handy for testing. Cold start on first query after idle. |
| **Supabase** | Postgres plus auth, storage and a dashboard if you add accounts later | Free (pauses after a week idle); Pro $25/mo | Great table viewer. **Lock it down** (below). |
| **AWS RDS / Cloud SQL** | Steady traffic, maximum control | From ~$12–15/mo for a small instance | More setup (VPC, backups, parameters). |
| Host's built-in Postgres (Render, Railway, Fly) | Simplest if the API is hosted there too | ~$5–20/mo | Same private network as the API. |

**Recommendation:** Supabase is a good choice, especially if you want accounts
or friends' herds later (Supabase Auth). Use it **as plain Postgres**:

- Connect the API with the **direct connection string** (or the session pooler), with TLS.
- **Turn off the Data API** (Settings → API) since the browser never talks to the
  DB directly. Otherwise every table is exposed through the public `anon` key
  unless you add Row Level Security policies.
- Create a dedicated, least-privilege role for the app.
- Turn on backups (point-in-time recovery on paid plans).

If you just want the cheapest thing for a small launch, **Neon** is the cheapest
while traffic is low.

---

## 14. Testing and running

```bash
docker compose up -d                          # start everything
docker compose logs -f api                    # watch the API (tick messages, errors)
docker compose restart api                    # if a code change wasn't picked up
docker compose exec -T api npm test           # unit tests
docker compose exec -T api npm run daily -- check
```

---

## 15. Interview talking points

- **"Why is the server authoritative?"** Games get cheated. The client only
  shows what the server says; answers, timing and scores are decided on the server.
- **"How do you match free-text answers?"** Normalize both sides, then an ordered
  set of rules: exact, alias, plural, curated typos, too broad, "a kind of"
  (suffix match with guard lists), then bounded edit distance (Damerau,
  length-based slack, first-letter rule, unique-nearest). Anything that is a
  correction is a *suggestion*, which keeps false positives harmless.
- **"Why freeze counts?"** Fairness: everyone on a day is scored against the same
  numbers, and the counts learn overnight from the closed day.
- **"Concurrency?"** Transactions with `SELECT … FOR UPDATE` on the play row and
  on the day row. Idempotent replies for repeated submits.
- **"Security?"** OWASP API Top 10: input validation, parameterized SQL, rate
  limiting, Helmet, generic errors, least exposure, and the known gap (anonymous
  IDs mean bots can mint identities) with a plan to close it.
- **"Scaling?"** The API is stateless (state is in Postgres), so you can run
  more instances behind a load balancer. The rate-limit store would move to Redis,
  and `tick()` is already safe to run on several servers because of the row locks.
