-- Daily game schema. Safe to run on every start (everything is IF NOT EXISTS).

-- The prompt bank. Prompts are reused across days; their answer counts grow
-- after every day they run.
CREATE TABLE IF NOT EXISTS prompts (
  id         text PRIMARY KEY,               -- slug from content/prompts.json
  text       text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS answers (
  id        serial PRIMARY KEY,
  prompt_id text NOT NULL REFERENCES prompts(id) ON DELETE CASCADE,
  name      text NOT NULL,
  count     integer NOT NULL CHECK (count >= 1),
  UNIQUE (prompt_id, name)
);

-- Every accepted spelling, already cleaned. The primary key is what stops one
-- spelling from pointing at two different answers.
CREATE TABLE IF NOT EXISTS answer_spellings (
  prompt_id text NOT NULL REFERENCES prompts(id) ON DELETE CASCADE,
  spelling  text NOT NULL,
  answer_id integer NOT NULL REFERENCES answers(id) ON DELETE CASCADE,
  kind      text NOT NULL CHECK (kind IN ('name', 'alias', 'typo')),
  PRIMARY KEY (prompt_id, spelling)
);

-- Answers that are too broad ("food" for "something you put on toast").
CREATE TABLE IF NOT EXISTS broad_terms (
  prompt_id text NOT NULL REFERENCES prompts(id) ON DELETE CASCADE,
  term      text NOT NULL,
  PRIMARY KEY (prompt_id, term)
);

CREATE TABLE IF NOT EXISTS dailies (
  day          date PRIMARY KEY,
  status       text NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'live', 'closed')),
  published_at timestamptz,
  closed_at    timestamptz
);

CREATE TABLE IF NOT EXISTS daily_prompts (
  day       date NOT NULL REFERENCES dailies(day) ON DELETE CASCADE,
  position  smallint NOT NULL CHECK (position BETWEEN 1 AND 5),
  prompt_id text NOT NULL REFERENCES prompts(id),
  label     text NOT NULL CHECK (label IN ('herd', 'stray')),
  PRIMARY KEY (day, position),
  UNIQUE (day, prompt_id)
);

-- Counts frozen when the day is published; all of that day's scoring uses these.
CREATE TABLE IF NOT EXISTS daily_counts (
  day       date NOT NULL REFERENCES dailies(day) ON DELETE CASCADE,
  prompt_id text NOT NULL REFERENCES prompts(id),
  answer_id integer NOT NULL REFERENCES answers(id) ON DELETE CASCADE,
  count     integer NOT NULL,
  PRIMARY KEY (day, answer_id)
);

CREATE TABLE IF NOT EXISTS plays (
  id          serial PRIMARY KEY,
  day         date NOT NULL REFERENCES dailies(day),
  player_id   text NOT NULL,
  player_name text NOT NULL DEFAULT '',
  preview     boolean NOT NULL DEFAULT false, -- test plays: never counted
  started_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (day, player_id)
);

CREATE TABLE IF NOT EXISTS play_answers (
  play_id   integer NOT NULL REFERENCES plays(id) ON DELETE CASCADE,
  position  smallint NOT NULL,
  opened_at timestamptz NOT NULL,
  locked_at timestamptz,
  answer_id integer REFERENCES answers(id),
  input     text,
  share     real,
  points    smallint,
  timed_out boolean NOT NULL DEFAULT false,
  PRIMARY KEY (play_id, position)
);

-- Rejected guesses, kept for the after-day review.
CREATE TABLE IF NOT EXISTS misses (
  id         serial PRIMARY KEY,
  day        date NOT NULL,
  prompt_id  text NOT NULL,
  play_id    integer REFERENCES plays(id) ON DELETE CASCADE,
  input      text NOT NULL,
  normalized text NOT NULL,
  reason     text NOT NULL CHECK (reason IN ('too_broad', 'not_listed')),
  reviewed   boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS misses_day_idx ON misses (day, prompt_id);

-- Each player gets the day's questions in their own random order.
ALTER TABLE plays ADD COLUMN IF NOT EXISTS question_order smallint[];

-- The prompt's label, so rounds can be picked straight from the database.
ALTER TABLE prompts ADD COLUMN IF NOT EXISTS label text;

-- Unlimited mode: practice rounds of 3 random cards, as many as you like.
-- They never change the answer counts.
CREATE TABLE IF NOT EXISTS unlimited_rounds (
  id         serial PRIMARY KEY,
  player_id  text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS unlimited_rounds_player_idx ON unlimited_rounds (player_id, created_at);

CREATE TABLE IF NOT EXISTS unlimited_questions (
  round_id  integer NOT NULL REFERENCES unlimited_rounds(id) ON DELETE CASCADE,
  position  smallint NOT NULL,          -- the order they're played in
  prompt_id text NOT NULL REFERENCES prompts(id),
  label     text NOT NULL CHECK (label IN ('herd', 'stray')),
  opened_at timestamptz,
  locked_at timestamptz,
  answer_id integer REFERENCES answers(id),
  input     text,
  share     real,
  points    smallint,
  timed_out boolean NOT NULL DEFAULT false,
  PRIMARY KEY (round_id, position)
);

-- Better judging: answers and spellings the AI referee added while people
-- played (kind 'ai'), and every ruling it made, so each guess is judged once.
ALTER TABLE answers ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'bank';
-- (the full list of kinds is set further down: this file runs on every start,
-- so narrowing it here would fail once a learned spelling exists)

CREATE TABLE IF NOT EXISTS judgements (
  prompt_id  text NOT NULL REFERENCES prompts(id) ON DELETE CASCADE,
  normalized text NOT NULL,
  verdict    text NOT NULL CHECK (verdict IN ('match', 'new', 'too_broad', 'invalid')),
  answer_id  integer REFERENCES answers(id) ON DELETE SET NULL,
  note       text,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (prompt_id, normalized)
);

-- The short "why it doesn't count" line the referee wrote for a guess.
ALTER TABLE judgements ADD COLUMN IF NOT EXISTS reason text NOT NULL DEFAULT '';

-- Unlimited: the time per question the player picked in Settings.
ALTER TABLE unlimited_rounds ADD COLUMN IF NOT EXISTS time_limit_ms integer NOT NULL DEFAULT 20000;

-- The answer shown with the question as an example ("Name a job. (Doctor)"): the
-- bank's most common one. It's worth 0 on both sides.
ALTER TABLE prompts ADD COLUMN IF NOT EXISTS example_id integer REFERENCES answers(id) ON DELETE SET NULL;

-- How hard a prompt is (easy, medium, hard): days go from easy to hard.
ALTER TABLE prompts ADD COLUMN IF NOT EXISTS level text NOT NULL DEFAULT 'medium';

-- Feedback from the in-game form. Spam is kept (marked) so the filter can be
-- checked, but only 'sent' rows ever leave the server (to GitHub Actions).
--   pending  passed the filter, not forwarded yet (no token, or GitHub was down)
--   sent     forwarded to GitHub
--   held     looked fine to a bot check but has a link or a blocked word: read it by hand
--   spam     bot signals (hidden field filled, sent too fast, many links, repeats)
CREATE TABLE IF NOT EXISTS feedback (
  id         serial PRIMARY KEY,
  player_id  text,
  kind       text NOT NULL CHECK (kind IN ('idea', 'bug', 'question', 'other')),
  message    text NOT NULL,
  status     text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'held', 'spam')),
  reason     text,
  attempts   smallint NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at    timestamptz
);
CREATE INDEX IF NOT EXISTS feedback_status_idx ON feedback (status, created_at);
CREATE INDEX IF NOT EXISTS feedback_player_idx ON feedback (player_id, created_at);

-- Every guess typed on a question (up to 20), so the answer list can learn
-- from them (api/src/daily/learn.js).
ALTER TABLE play_answers ADD COLUMN IF NOT EXISTS tries text[] NOT NULL DEFAULT '{}';
ALTER TABLE unlimited_questions ADD COLUMN IF NOT EXISTS tries text[] NOT NULL DEFAULT '{}';

-- Spellings of answers learned from players: the head spelling, and the
-- misspellings grouped with it (these get "Did you mean ...?").
ALTER TABLE answer_spellings DROP CONSTRAINT IF EXISTS answer_spellings_kind_check;
ALTER TABLE answer_spellings ADD CONSTRAINT answer_spellings_kind_check
  CHECK (kind IN ('name', 'alias', 'typo', 'ai', 'learned', 'learned_typo'));

-- Learned answers: when they were learned and how many trusted players typed
-- them, for the daily Discord report (api/src/ops/report.js).
ALTER TABLE answers ADD COLUMN IF NOT EXISTS learned_at timestamptz;
ALTER TABLE answers ADD COLUMN IF NOT EXISTS learned_players integer;

-- Spellings removed with `npm run daily -- unlearn`, or turned down on the
-- stats page (api/src/ops/review.js): never learned or listed again.
CREATE TABLE IF NOT EXISTS unlearned (
  prompt_id  text NOT NULL REFERENCES prompts(id) ON DELETE CASCADE,
  spelling   text NOT NULL,
  removed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (prompt_id, spelling)
);

-- Problems the server ran into, for the daily Discord report (kept 30 days).
CREATE TABLE IF NOT EXISTS server_errors (
  id      serial PRIMARY KEY,
  at      timestamptz NOT NULL DEFAULT now(),
  kind    text NOT NULL, -- what went wrong, e.g. 'Request failed'
  place   text NOT NULL, -- where: a route or a background job
  message text NOT NULL,
  hint    text NOT NULL DEFAULT '' -- where to look
);
CREATE INDEX IF NOT EXISTS server_errors_at_idx ON server_errors (at);

-- Friends mode: each barn (room) as it stands, so a restart or a deploy
-- doesn't end a game in progress (api/src/friends/barn.js). Barns idle for a
-- few hours are deleted.
CREATE TABLE IF NOT EXISTS barns (
  code       text PRIMARY KEY,
  state      jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Friends mode adds answers (and likes) to the worldwide counts like
-- Unlimited does: once per player per prompt for an answer, once per player
-- per answer for a like (key: 'answer' or 'like:<answer id>').
CREATE TABLE IF NOT EXISTS barn_tallies (
  player_id  text NOT NULL,
  prompt_id  text NOT NULL,
  key        text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (player_id, prompt_id, key)
);

-- Where a new player came from, saved once per device on its first visit: a
-- tag from the link (?ref=reddit, a share, a friends invite) or the site that
-- linked to the game (its host name only). For the stats page.
CREATE TABLE IF NOT EXISTS arrivals (
  player_id  text PRIMARY KEY,
  source     text NOT NULL,          -- e.g. 'reddit', 'share', 'invite', 'direct'
  referrer   text NOT NULL DEFAULT '', -- e.g. 'www.reddit.com'
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS arrivals_created_idx ON arrivals (created_at);

-- A daily is 3 cards, each one prompt asked both ways (Herd, then Stray): 6
-- positions, and a prompt runs once per side.
ALTER TABLE daily_prompts DROP CONSTRAINT IF EXISTS daily_prompts_position_check;
ALTER TABLE daily_prompts ADD CONSTRAINT daily_prompts_position_check CHECK (position BETWEEN 1 AND 6);
ALTER TABLE daily_prompts DROP CONSTRAINT IF EXISTS daily_prompts_day_prompt_id_key;
CREATE UNIQUE INDEX IF NOT EXISTS daily_prompts_side_idx ON daily_prompts (day, prompt_id, label);
