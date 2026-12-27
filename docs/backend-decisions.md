# Herd or Stray: backend walkthrough, decisions and the road to production

This guide goes with [backend.md](backend.md), which covers *what* each part
does. This one covers the order things run in, *why* they were built this way,
what else could have been used, and what it takes to go live.

Prices are approximate as of late 2026, taken from third-party roundups.
Always check the vendor's own pricing page before deciding.

---

## Part 1. How the backend starts and runs (call trees)

### 1.1 Start-up

`docker compose up` starts three containers: **db**, **api** and **web**. The
api waits for db's health check (`pg_isready`), then runs `npm run dev`, which
is `node --watch src/index.js`.

```
src/index.js  (runs top to bottom once)
├─ express()                                  create the app
├─ app.disable('x-powered-by')
├─ app.set('trust proxy', trustProxy())       security.js: reads TRUST_PROXY
├─ app.use(headers)                           security.js: helmet
├─ app.use('/api', limits.all)                security.js: 240 req/min per IP
├─ app.use(express.json({limit:'10kb'}))      parses JSON bodies
├─ app.get('/api/health', …)
├─ app.use([...answer paths], limits.answers) and the other per-route limits
├─ app.use('/api/daily',     dailyRoutes)     routes.js
├─ app.use('/api/unlimited', unlimitedRoutes) routes.js
├─ app.use('/api/player',    playerRoutes)    routes.js
├─ app.use('/api', notFound)                  JSON 404
├─ app.use(errors)                            last-resort error handler
│
├─ await migrate()                            setup.js
│   └─ pool.query(schema.sql)                 creates/updates every table (idempotent)
│
├─ if DAILY_AUTOLOAD=1: await autoload()      setup.js
│   ├─ readBank()                             content.js: reads content/prompts.json
│   └─ withTx → syncBank(client, bank)        content.js: upserts prompts, answers,
│                                             spellings, broad terms (keeps counts)
│
├─ startScheduler()                           service.js
│   ├─ run() now
│   └─ setInterval(run, 60_000)               every minute
│        └─ tick()                            see 1.2
│
└─ app.listen(3000)
```

Imports run before anything else. `db.js` creates the `pg.Pool` (up to 10
connections by default); no connection opens until the first query.

### 1.2 The minute timer: `tick()` in service.js

```
tick(now)
├─ today = gameDay(now)                                  clock.js: date in America/New_York
├─ PLAN
│   ├─ readBank()                                        content.js
│   └─ withTx → planDays(client, bank, today)            content.js
│        ├─ readBlocked()                                blocked-words.txt
│        ├─ SELECT id FROM prompts                       which prompts are loaded
│        ├─ checkPrompt(p, blocked) for each             keep only valid prompts
│        ├─ runDays(client)                              when each prompt ran / will run
│        └─ for today … today+7:
│             ├─ skip if live/closed, or already fine
│             ├─ pickFor(day, usable, runs)              3 prompts from the day's theme, each Herd + Stray
│             └─ scheduleDay(client, daily)              INSERT dailies + daily_prompts
├─ CLOSE   for each live day before today:
│   └─ withTx
│        ├─ SELECT … FOR UPDATE                          lock the day row
│        ├─ UPDATE answers SET count += votes from that day's plays
│        └─ UPDATE dailies SET status='closed'
└─ PUBLISH if today is 'scheduled':
    └─ withTx
         ├─ SELECT … FOR UPDATE
         ├─ INSERT INTO daily_counts (copy of today's answer counts)   the freeze
         └─ UPDATE dailies SET status='live'
```

### 1.3 One request (example: a daily guess)

```
POST /api/daily/answer   {position:3, text:"cwo"}   header x-player-id: …
│
├─ helmet → rate limit (all) → express.json → rate limit (answers)
├─ dailyRoutes  →  handle(answer)                       routes.js
│   ├─ input(req)                                       validates player id / day / position / name / round
│   ├─ needs a player id? otherwise 400
│   └─ await answer(args)                               service.js
│        ├─ receivedAt = Date.now()
│        ├─ withTx: dayFor() → questionsOf()            which prompt is question 3
│        ├─ resolveGuess(promptId, text)                guess.js
│        │   ├─ SELECT spellings, broad terms
│        │   └─ makeMatcher(spellings, broad)(text)     text.js
│        │        └─ normalize → exact/alias/plural/typo/ai/broad/kindOf/closest/closestTail
│        └─ withTx:
│             ├─ dayFor, findPlay, SELECT play_answers … FOR UPDATE
│             ├─ already locked?   → return it again
│             ├─ too late?         → lock at 0 points (timed out)
│             ├─ empty/not listed/too broad → INSERT misses → {status:'retry'}
│             ├─ via in SUGGEST_VIA → {status:'suggest', suggestion}
│             └─ match → countsFor (frozen counts) → score() → UPDATE play_answers → {status:'locked'}
└─ res.json(result)   or GameError → {error} with its status   or crash → 500
```

The other routes follow the same shape:

```
GET  /api/daily            → state()        dayFor → questionsOf → findPlay → expireLate → build view
POST /api/daily/start      → start()        dayFor → INSERT plays (shuffled order) → state()
POST /api/daily/open       → open()         findPlay FOR UPDATE → earlier ones locked? → INSERT play_answers(opened_at) → state()
POST /api/unlimited/new    → newRound()     60/hour check → candidate prompts → pickFor → INSERT round + 6 questions → unlimitedState()
POST /api/unlimited/open   → unlimitedOpen()
POST /api/unlimited/answer → unlimitedAnswer()   same as answer(), live counts, +1 vote (once per player per prompt)
POST /api/player/delete    → deletePlayer() DELETE plays, DELETE unlimited_rounds (cascades)
```

### 1.4 The browser side, for context

```
web/src/App.jsx → DailyScreen.jsx
└─ web/src/daily/api.js
    ├─ playerId()          random 32-hex id, created once and kept in localStorage
    ├─ call(path, body)    fetch('/api/daily…', {headers:{'x-player-id'}})
    └─ callUnlimited(...)  same, plus the saved round number
```

---

## Part 2. Why it was built this way

Each decision lists what was chosen, why, and the main alternatives.

### 2.1 The server decides everything

- **Chosen:** the client gets only the prompt text and results. The answer list,
  timer and score all live on the server.
- **Why:** anything sent to a browser can be read or changed. With answer lists
  on the client, anyone could open DevTools and score 500.
- **Alternatives:** check answers in the browser (instant, works offline, and
  trivially cheatable); or send hashed answers (still guessable for short words).

### 2.2 Rule-based matching instead of AI

- **Chosen:** deterministic rules in `text.js`. An AI referee existed earlier
  and you removed it.
- **Why:** it's free, takes microseconds, gives the same answer every time, can
  be unit-tested, and sends no player data to a third party.
- **Alternatives:**
  - An LLM judge: understands meaning, but costs money, adds latency and can be inconsistent.
  - Embeddings / vector similarity (pgvector): matches by meaning, needs a model and tuning.
  - Phonetic matching (Soundex, Metaphone): catches "sounds like" typos; could be added as one more rule.
  - Postgres `pg_trgm` trigram similarity: fuzzy search inside the DB.
- **Trade-off:** the rules only know what's in `prompts.json`, so the `misses`
  table plus the `report` command are how the list grows.

### 2.3 Suggest instead of auto-accept for fuzzy matches

- Edit distance sometimes picks the wrong word ("beans" vs "jeans"). Asking
  "Did you mean → X?" makes a wrong guess harmless: the player just says no.
- **Alternative:** auto-accept above a confidence threshold. Faster, but
  occasionally wrong without the player knowing.

### 2.4 Popularity scoring with frozen counts

- **Chosen:** score against the most popular answer's count (1–100). The daily
  uses a copy of the counts frozen at midnight.
- **Why frozen:** everyone on the same day is judged against the same numbers,
  and a score can't change while you play. Counts learn when the day closes.
- **Alternatives:**
  - Live counts: early players are scored against the seed data, and the scores
    can be gamed mid-day.
  - Score by share of total (count/total): punishes prompts with many answers;
    that was the old 30/60/100 feel.
  - Score at the end of the day only (like Family Feud survey reveals): fairest,
    but players wait for their score.

### 2.5 Anonymous player IDs, no accounts

- **Chosen:** a random ID in localStorage.
- **Why:** no sign-up friction, very little personal data, no password storage.
- **Downsides:** clearing the browser loses your history; a script can make new
  IDs at will (the bot risk).
- **Alternatives:**
  - Accounts with email magic links, or "Sign in with Google/Apple": Supabase
    Auth, Clerk, Auth0, Firebase Auth.
  - Signed session cookies (HttpOnly) from the server instead of a client-made
    ID: the server mints the ID, so it can rate-limit ID creation.
  - Device attestation / CAPTCHA (Cloudflare Turnstile) on start, to stop bots.

### 2.6 Content in a JSON file, synced to the DB

- **Chosen:** `prompts.json` in git, loaded into Postgres on start.
- **Why:** questions are reviewed and versioned like code, and the checker runs
  before anything reaches players.
- **Alternatives:** an admin web page (needs auth and is a new attack surface),
  a headless CMS (Sanity, Strapi), or a spreadsheet import.

### 2.7 The scheduler lives in the API process

- **Chosen:** `setInterval` every minute in the API, safe because of row locks.
- **Why:** one process to run, nothing else to set up, and a restart catches up
  on missed work.
- **Alternatives:**
  - A cron job (host cron, GitHub Actions, Render Cron, Supabase `pg_cron`) that
    runs `npm run daily -- tick` once at midnight.
  - A job queue (BullMQ with Redis, pg-boss on Postgres).
  - With several API servers, every one ticks. The locks make that safe, but a
    single cron is cleaner at scale.

### 2.8 Express and plain SQL, no ORM

- **Chosen:** Express 5 with the `pg` driver and hand-written SQL.
- **Why:** few dependencies, you see exactly what each query does, and it is easy to explain.
- **Alternatives:**
  - Frameworks: Fastify (faster, built-in schema validation), Hono (tiny, runs
    on edge/serverless), NestJS (structured, heavier), Python FastAPI, Go.
  - Query layers: Prisma or Drizzle (typed queries and migrations), Knex (query builder).
  - Validation libraries: Zod or Valibot instead of the hand-written checks in `routes.js`.
- **Note:** `schema.sql` re-runs on every start. That's fine while it only
  *adds* things. For renames or drops, move to a migration tool (node-pg-migrate,
  Drizzle Kit, Prisma Migrate, Flyway) so each change runs exactly once.

### 2.9 Postgres

- **Why:** the data is relational (prompts → answers → spellings; plays →
  answers), it needs transactions and row locks for fair scoring, and SQL makes
  reports easy. Postgres is free, standard, and available on every host.
- **Alternatives:** see Part 5.

### 2.10 Docker Compose for development

- One command starts the same setup on any machine. The dev servers (`--watch`,
  Vite) are for development only; see Part 4.

---

## Part 3. The API style: REST, and the other options

### What this is

A small **JSON-over-HTTP, REST-style** API. Resources live at URLs
(`/api/daily`, `/api/unlimited`); `GET` reads, `POST` makes changes; the replies
are JSON with standard status codes (400, 404, 409, 429).

It's REST-*ish* rather than strict REST: actions like `/open` and `/answer` are
verbs (an "RPC over HTTP" style). That suits a game, where the operations are
actions ("answer question 3"), not documents to edit.

### Why this style

- The game has about 10 operations, each a short request and reply.
- Every browser, tool (curl, Postman) and host understands it; nothing special to install.
- Easy to cache, log, rate-limit and secure with standard middleware.
- It's what most interviewers expect you to be fluent in.

### Other options

| Style | What it is | Good for | For this game |
| --- | --- | --- | --- |
| **REST / JSON** (current) | Resources and verbs over HTTP | Most web apps; public APIs | Good fit |
| **GraphQL** | One endpoint; the client asks for exactly the fields it wants (Apollo, Yoga) | Many screens with different data needs; mobile apps; many clients | Overkill: few screens, fixed data. Adds caching and security complexity (query cost limits). |
| **tRPC** | Call server functions from TypeScript with shared types, no schema files | Full-stack TypeScript monorepos | Nice if you move to TypeScript: type errors would show across client and server. |
| **gRPC** | Binary Protocol Buffers over HTTP/2, generated clients | Service-to-service, high throughput | Browsers need gRPC-Web plus a proxy. No benefit here. |
| **WebSockets / Socket.IO** | A two-way connection that stays open | Real-time: chat, live multiplayer, live leaderboards | **Needed for "Join/Start a herd"** (friends playing live). Keep REST for the rest. |
| **Server-Sent Events** | Server-to-client stream over HTTP | Live updates one way (scores ticking in) | A simpler alternative to WebSockets for spectating. |
| **Backend-as-a-Service** (Supabase Data API, Firebase) | The browser talks to the DB directly, guarded by security rules | Fast prototypes, CRUD apps | Risky for a game: scoring logic must stay on a server. You'd still need server functions (Edge Functions / Cloud Functions). |
| **Serverless functions** (Vercel/Netlify/Cloudflare Workers, AWS Lambda) | Each endpoint is a function, billed per call | Spiky traffic, no server to manage | Works well with this API's shape. The timer would move to a cron, and you'd need a pooled DB connection (see 5.4). |

**Recommendation:** keep REST for the game. Add **WebSockets** (or a hosted
service like Ably, Pusher or Supabase Realtime) only when you build friends'
herds. Consider **TypeScript** (and maybe tRPC) once the codebase grows.

---

## Part 4. Steps to make it a production game

Roughly in order. Steps 1–6 are needed for any public launch.

> **Chosen setup:** one DigitalOcean droplet with Caddy, the API and Postgres in
> Docker, and a GoDaddy domain. Step-by-step instructions are in [deploy.md](deploy.md).
> Steps 1, 3 and 4 below are already done in `compose.prod.yaml`.

### Must-do

1. **Production builds.**
   - Web: `npm run build`, then serve `web/dist` as static files from a host or CDN.
   - API: a production Dockerfile with `npm ci --omit=dev`, `NODE_ENV=production`,
     `USER node` (not root), `CMD ["node","src/index.js"]`, and a `HEALTHCHECK` on `/api/health`.
2. **Hosting.** Pick a pattern:
   - **Simplest:** a PaaS such as Render or Railway (API + Postgres in one place;
     static site free or cheap). About $7–25 a month to start.
   - **Split:** web on Vercel, Netlify or Cloudflare Pages (free); API on Render,
     Fly.io or Railway; DB on Neon or Supabase.
   - **Big-cloud:** AWS (App Runner/ECS + RDS) or Google Cloud (Cloud Run + Cloud
     SQL). Most control, most setup.
3. **A domain and HTTPS.** Buy a domain (~$10–15 a year). The hosts above give
   free TLS certificates. Put the API under the same domain (`/api` via the
   host's rewrites) so you don't need CORS.
4. **Production settings.** `DAILY_PREVIEW` off, `TRUST_PROXY` = the real proxy
   count, a strong DB password from the host's secret store, `DATABASE_URL` with
   `sslmode=require`.
5. **Database setup.**
   - Create an app role with only SELECT/INSERT/UPDATE/DELETE.
   - Turn on automated backups and test a restore once.
   - Move from "run schema.sql on every start" to a migration tool before your
     first destructive change.
6. **Legal and privacy.** Update the privacy notice for the real host and
   contact; add terms of use. For EU or California players, the notice and the
   delete button already cover the basics. Keep the under-13 rule (COPPA).

### Should-do soon after launch

7. **Monitoring.**
   - Error tracking: Sentry (free tier).
   - Uptime ping on `/api/health`: UptimeRobot or Better Stack (free).
   - Structured logs: pino instead of console.
8. **Bot and abuse protection.**
   - Cloudflare in front (free): DDoS protection and caching of static files.
   - Turnstile on "Start".
   - Only count votes from finished games.
   - Cap new player IDs per IP.
9. **The admin workflow.** Run `npm run daily -- report` daily (or a scheduled
   job that emails it), and add answers from `misses`.
10. **CI.** A GitHub Actions workflow that runs `npm test`, the content check,
    lint and the build on every push; Dependabot for dependency updates.
11. **Content runway.** 120 prompts at 5 a day lasts about 24 days before
    repeats. Aim for several hundred before launch.

### Later, if it grows

12. **Accounts** (Supabase Auth, Clerk or Auth.js) for streaks across devices,
    friends, and leaderboards.
13. **Friends' herds** with WebSockets or a realtime service.
14. **Scale-ups:** see 5.4.
15. **Analytics:** privacy-friendly ones (Plausible, Umami, PostHog). Update
    the privacy notice if you add any.
16. **Mobile apps:** wrap the web app with Capacitor, or build a PWA (add a
    manifest and service worker so it can be "installed").

---

## Part 5. Databases: options, prices, traffic

### 5.1 What this game actually needs

Rough estimates; measure real numbers after launch.

- **Requests per daily play:** about 1 state + 1 start + 5 opens + ~8 guesses + a
  few state refreshes ≈ **20 requests**, each 2–8 small indexed queries.
- **10,000 players a day** ≈ 200,000 requests a day ≈ **2–3 per second on
  average**. If many play right at midnight, plan for **~10× peaks (20–50 per second)**.
- **Storage:** about 1 KB per play including answers and misses. 10,000 players
  a day ≈ 10 MB a day ≈ **3–4 GB a year**.
- **Conclusion:** the smallest paid Postgres (0.25–1 vCPU, 0.5–1 GB RAM)
  comfortably handles tens of thousands of daily players. **Price is about
  convenience, backups and uptime, not raw capacity.**

### 5.2 Managed Postgres (the app works on any of these unchanged)

| Provider | Free tier | Entry paid | Pricing model | Best when |
| --- | --- | --- | --- | --- |
| **Neon** | Yes (small compute and storage) | Launch ~$19/mo, or usage (~$0.11 per compute-hour, ~$0.35/GB) | Serverless; scales to zero when idle | Low or spiky traffic; cheapest start; DB branches for testing |
| **Supabase** | Yes (pauses after ~1 week idle) | Pro $25/mo (includes $10 compute credit) | Fixed plan + usage | You want auth, storage, realtime and a nice dashboard later |
| **Render Postgres** | Free trial DB (expires) | ~$19/mo (1 GB RAM) + $0.30/GB storage | Flat per instance | API also on Render; predictable bills |
| **Railway** | Trial credit | Usage-based (often $5–20/mo small) | Metered CPU/RAM/disk | Fastest setup; bills can grow under load |
| **Fly.io Managed Postgres** | – | Basic ~$38/mo + storage | Flat | API on Fly, close to users worldwide |
| **PlanetScale (Postgres)** | – | From ~$5/mo | Plan | Fast, good tooling, room to scale |
| **DigitalOcean** | – | ~$15/mo | Flat | Simple, predictable |
| **AWS RDS / Aurora** | 12-month free tier for new accounts | ~$12–15/mo smallest instance + storage | Per instance-hour | Steady traffic; full control; already on AWS |
| **Google Cloud SQL / Azure** | Credits | Similar to RDS | Per instance-hour | Already on that cloud |
| **Self-hosted** on a $5–6 VPS (Hetzner, DO) | – | ~$5/mo | Fixed | Cheapest; **you** handle backups, updates and security |

### 5.3 Non-Postgres options (would need code changes)

| Option | Type | Price | Fit |
| --- | --- | --- | --- |
| **SQLite / Turso / Cloudflare D1** | SQL (SQLite) | Free tiers, then cheap | Great for small apps. Row locks are weaker: fewer concurrent writers. Small SQL changes needed. |
| **MySQL** (PlanetScale, RDS) | SQL | Similar to Postgres | Works, but no benefit over Postgres here. |
| **Firebase Firestore** | Document NoSQL | Free tier, then per read/write | Realtime built in. Counting, reports and transactions across tables are harder. A big rewrite. |
| **MongoDB Atlas** | Document NoSQL | Free M0, then ~$57/mo M10 | Flexible documents. This data is relational, so no real gain. |
| **DynamoDB** | Key-value NoSQL | Pay per request (pennies at this scale) | Huge scale and serverless, but you design around access patterns; ad-hoc reports are painful. |
| **Redis / Valkey** (Upstash) | In-memory | Free tier, then per request | **An add-on, not a replacement**: rate limits across servers, caching, leaderboards. |

**Verdict:** stay on Postgres. Start on **Neon** (cheapest) or **Supabase**
(if you'll want accounts and realtime). Both are a connection-string change.

### 5.4 Handling more traffic, step by step

Do these only when measurements show the need, in this order:

1. **Indexes.** Check slow queries with `EXPLAIN ANALYZE` and the
   `pg_stat_statements` extension. The main lookups (`plays (day, player_id)`,
   `answer_spellings (prompt_id, …)`) already have keys.
2. **Cache content in memory.** `resolveGuess` reads a prompt's spellings on
   every guess. They only change on sync, so keep them in a `Map` in the API
   (cleared on sync) to remove most read queries.
3. **Connection pooling.** Each API instance holds up to 10 connections; small
   databases allow about 25–100. With several instances or serverless, use the
   provider's pooler (Neon/Supabase include PgBouncer-style poolers) and keep
   `max` low.
4. **Run more API instances** behind the host's load balancer. The API keeps no
   state in memory except rate-limit counters, so move those to **Redis**
   (`rate-limit-redis` store) so the limits are shared.
5. **Move the scheduler** to one cron job, so it doesn't run on every instance.
6. **CDN** for the web app (any static host does this). The API replies are per
   player, so don't cache them, except perhaps the public parts of a day.
7. **A bigger database** (vertical scaling): usually one click. Then **read
   replicas** for reports and leaderboards.
8. **Archive old data:** move `misses` and old plays into summary tables, or
   delete them after the retention period in your privacy notice.
9. **Load-test before a launch spike:** k6, Artillery or autocannon against a
   staging copy, simulating the midnight rush.

---

## Sources

- [Express security best practices](https://www.expressjs.com/en/advanced/best-practice-security.html)
- [OWASP API Security Top 10](https://owasp.org/www-project-api-security/)
- [Postgres hosting comparison 2026 (dev.to)](https://dev.to/philip_mcclarence_2ef9475/best-postgresql-hosting-in-2026-rds-vs-supabase-vs-neon-vs-self-hosted-5fkp)
- [Managed PostgreSQL comparison 2026, $0 to $475/month (dev.to)](https://dev.to/selfhost/managed-postgresql-comparison-2026-0-to-475month-1g1b)
- [Postgres hosting pricing (Bytebase)](https://www.bytebase.com/blog/postgres-hosting-options-pricing-comparison/)
- [Neon: best Postgres hosting for SaaS](https://neon.com/guides/best-postgres-hosting-saas-and-ai-agents-2026)
- [Render: managed PostgreSQL pricing 2026](https://render.com/articles/managed-postgresql-pricing-2026)
- [Render vs Railway vs Fly.io 2026](https://tech-insider.org/render-vs-railway-vs-fly-io-2026/)
- [Railway vs Render vs Fly vs DigitalOcean cost 2026](https://infratally.com/articles/railway-vs-render-vs-fly-vs-digitalocean-paas-2026/)
- [Cheapest cloud database 2026](https://cloudpricecheck-com.pages.dev/cheapest/cloud-database)
- [Supabase: hardening the Data API](https://supabase.com/docs/guides/api/hardening-data-api)
- [Supabase: connecting to Postgres](https://supabase.com/docs/guides/database/connecting/connecting-to-postgres)
