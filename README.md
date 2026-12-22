# Krikbuzz Live

A real-time cricket match centre: live scoreboard, ball-by-ball feed with AI commentary, over predictions with a live leaderboard, fan chat with AI moderation, and "Ask the match". A simulator keeps the `demo` match live forever (a ball every 2.5 seconds).

**Live demo:** _add your deployed URL here_ &nbsp;|&nbsp; **Design:** see [ARCHITECTURE.md](ARCHITECTURE.md)

TypeScript end to end: Fastify and `ws` on Node 22, Postgres, React + Vite + Tailwind PWA.

## Run it

```bash
npm install
npm run db        # embedded Postgres on :54329 (skip if you have your own, set DATABASE_URL)
cp .env.example .env
npm run dev       # API + WebSocket + simulator on :3000
npm run dev:web   # UI on http://localhost:5173
```

Production: `npm run build && npm start` serves the API, the WebSocket hub and the built UI from one port. `docker compose up --build` runs two app instances with Postgres and Redis (ports 3001 and 3002).

Set `GROQ_API_KEY` or `GEMINI_API_KEY` to enable the LLM (Groq uses `openai/gpt-oss-120b` for Ask, moderation and summaries, and `openai/gpt-oss-20b` for commentary; both are overridable). Without a key everything still works: commentary, moderation and Ask fall back to deterministic data-driven logic.

Admin: `ADMIN_EMAIL` / `ADMIN_PASSWORD` are seeded on boot (defaults `admin@krikbuzz.live` / `admin12345` in development; required in production).

## API contract

| Endpoint | Notes |
|---|---|
| `GET /api/health` | `{ "status": "ok" }` |
| `POST /api/auth/signup`, `POST /api/auth/login` | `{ token, user }`, bearer JWT. Signup always creates a `fan`. |
| `GET /api/matches`, `GET /api/matches/:id` | match list; snapshot with scorecard, position and the open prediction over |
| `GET /api/matches/:id/balls?since=<seq>` | `{ balls }`, every ball after `seq`, in order |
| `WS /ws?matchId=<id>&since=<seq>` | messages: `hello`, `ball` (increasing `seq`), `ready`, `commentary`, `chat`, `leaderboard`, `summary`, `overStart`, `overEnd` |
| `POST /api/matches/:id/predictions` | `{ innings, over, bucket }`, bucket `0-5` / `6-10` / `11+` |
| `GET /api/matches/:id/leaderboard` | ranked fans |
| `POST /api/matches/:id/chat` | `{ text }`; 429 over 5 messages per 10 s, 422 when moderation blocks |
| `POST /api/matches/:id/ask` | `{ question }` gives `{ answer }` |
| `POST /api/matches/:id/simulate` | admin only, `{ count }` bowls extra balls now |
| `GET /api/matches/:id/summaries` | AI innings summaries with 3 highlights |
| `POST /api/push/subscribe` | Web Push subscription for wicket alerts |

## Feature status

| Requirement | Status | Evidence |
|---|---|---|
| M1 Auth and roles (fan, admin enforced on the server) | Done | contract tests for 401, 403, role escalation |
| M2 Live feed, sequenced balls, correct scorecard | Done | engine and scorecard unit tests |
| M3 Realtime fan-out under 1 s, replay on reconnect | Done | 50-client load test, browser offline/reconnect check |
| M4 Predictions: lock, one per over, scoring, live leaderboard | Done | race and scoring tests |
| M5 Fan chat: realtime, 5 per 10 s, AI moderation (422) | Done | contract tests, browser check |
| M6a AI commentary for every ball, never blocking | Done | grounded batch generation with template fallback |
| M6b Ask the match, grounded, refuses the rest | Done | answer and refusal tests |
| M7 Responsive UI, states, keyboard and screen reader basics | Done | axe-core audit with zero violations on every tab |
| G1 Two instances with Redis pub/sub | Done | cluster test incl. failover, Docker Compose run |
| G2 AI innings summary with 3 highlights | Done | summaries endpoint and tests |
| Bonus: wicket push, offline PWA, voice Ask | Done | push mocked at the push service, offline reload and voice stubbed in the browser test |

## Test logins

- **Fan:** sign up in the app (any email, password of 8 or more characters), or `POST /api/auth/signup`.
- **Admin:** email from `ADMIN_EMAIL`, password from `ADMIN_PASSWORD` (see `.env.example`). Local development defaults are `admin@krikbuzz.live` / `admin12345` when no `.env` overrides them. Admin-only call: `POST /api/matches/demo/simulate` with `{ "count": 10 }`.
- Deployed credentials: _add the ones you give evaluators here_.

## AI usage log

**AI used to build this project.** The code, tests and documentation were produced with an AI coding assistant (Claude Code) working in this repository, directed and reviewed by the repository owner. This includes the architecture, server, frontend, tests and scripts. All commits are made under the owner's account.

**AI used inside the product** (Groq `openai/gpt-oss-120b` and `openai/gpt-oss-20b`, with Gemini `gemini-3.1-flash-lite` as fallback):

| Feature | What the model does | Guardrails |
|---|---|---|
| Ball commentary | One request per innings writes one line per delivery from that delivery's data | Every number, number word, ordinal and player name is checked against the delivery; otherwise a template line is used |
| Chat moderation | Classifies messages the local filter allowed | Local filter runs first; fails closed on the local filter if the model is down |
| Ask the match | Routes a question to fixed data queries when keywords do not, then phrases the returned facts | Answers are checked against the facts; out-of-scope and injection attempts are refused before any model call |
| Innings summary | Writes a summary and 3 highlights from innings stats | Same grounding check, template fallback |

Models and quotas are tracked per model; with no key set everything runs on the template fallbacks.

## How it works

**Data model.** Every delivery is a row `(match_id, seq)` with innings, over, legal flag, runs, extras, wicket info and the running score after the ball. `seq` is assigned in memory and is gapless per match; the database write is queued in order and never sits on the fan-out path. Overs count legal balls only (wides and no-balls do not advance the over). The demo plays 5-over innings, two per game, and loops: innings numbers and `seq` keep increasing forever.

**How a reconnecting fan gets missed balls.** The client keeps the last `seq` it saw and reconnects to `/ws?since=<seq>`. The server registers the socket as *not ready*, reads every ball after `seq` (memory window, falling back to Postgres) and sends them in order. Balls that go live during the replay are buffered for that socket, then flushed after the replay with anything `<= lastSent` dropped. Only then is the socket marked ready and sent `ready`. No gaps, no reordering, no duplicates; the client also ignores any `seq` it already has.

**Realtime path.** A ball is appended in memory, serialized once, and written to every socket in the match room, in the same tick. Postgres, commentary and scoring all happen after that. Measured locally with 50 clients: max fan-out spread 14 ms, with a mid-test drop and replay of 25 clients (`node scripts/loadtest.mjs ws://host 50 30`).

**Predictions.** Fans predict the runs bucket of an over; the over locks the moment its first ball is bowled (server position, re-checked after the insert so a race cannot sneak in). `unique (user, match, innings, over)` makes double predictions impossible even under concurrent requests. When an over ends it is scored once (`points is null` guard): 10 for the right bucket, 3 for the adjacent one. The leaderboard is pushed over the socket.

**Chat.** Sliding-window limiter (5 per 10 s per user, 429 with `Retry-After`), then moderation: a normalising local filter (leetspeak, repeated letters, spaced letters) plus an LLM check; if the LLM is down it fails closed on the local filter. Blocked messages are never stored and return 422.

**How the AI is stopped from inventing stats.**
- Commentary is generated from ball data only. The simulator plans each innings up front, so one LLM request writes a line for every delivery of the innings (about 35 lines for one request, which is what makes AI commentary for every ball affordable on a free quota). Each line is validated against its own delivery: every number and number word (including ordinals like "second") must appear in that delivery's data, and player names must be the batter, bowler or dismissed player. A line that fails, or any ball when the quota is gone or the LLM is down, gets a template line built from the same data. The ball is on every screen first; commentary arrives as a separate `commentary` message keyed by `seq`, so it can never block the feed.
- "Ask the match" never lets the model recall numbers. A router picks from a fixed catalogue of queries (top scorer, score, bowlers, player stats, wickets, boundaries, extras, chase, prediction leaders), the server runs them against stored data, and the model may only phrase the returned facts. A grounding check rejects any answer containing a number or name not in those facts and falls back to a template. Questions outside the catalogue (the future, other matches, history, prompt injection) get an explicit refusal.
- Innings summaries use the same facts-only plus validation approach.

**What breaks first at 100,000 fans.**
1. One Node process holding all sockets: memory per socket and the per-ball send loop, then the event loop. Mitigation already built: serialize once, no per-socket work beyond `send`, buffered-amount guard, `REDIS_URL` runs N instances that share events over Redis pub/sub, with one leader (Postgres advisory lock) running the simulator, scoring and AI.
2. The 3-second thundering herd of HTTP reads and reconnect storms: snapshots are tiny, clients back off with jitter, and `since` replay is served from memory.
3. Postgres: chat writes and leaderboard queries. Next steps are batching chat inserts, caching the leaderboard for a second, and moving the chat rate limiter to Redis (it is per instance today).
4. LLM quota: free Groq keys allow about 100 requests per model per day. Commentary costs one request per innings (not per ball), limits are tracked per model from the response headers with automatic fallback to the second model (and Gemini if configured), and moderation, Ask and summaries keep protected reserves. Set `LLM_COMMENTARY=off` to use templates only.

## Tests

```bash
npm test             # unit and contract tests (server and web), needs `npm run db`
npm run e2e          # real browser (Edge) end to end run: UI flows, axe accessibility audit, offline
npm run cluster-test # two server processes + Redis (needs Redis on localhost:6379)
npm run loadtest -- ws://localhost:3000 50 30   # 50 WebSocket clients with a drop and replay
```

- **Unit and contract (79 tests):** scoring engine and scorecard maths, innings planning, prediction rules, rate limiter, moderation filter, grounding validators, auth and roles, matches and replay, predictions (locking, duplicates, races, scoring), chat (422, 429, Unicode), Ask (answers and refusals), wicket push (mocked push service), WebSocket hub (ordering, replay during live traffic, 50 clients under 1 s), frontend formatting helpers.
- **Browser end to end (29 checks):** drives the production build in a real browser. It signs up through the UI, predicts, chats (blocked and rate limited), uses Ask and voice Ask (stubbed speech engine), enables wicket alerts (stubbed push service), runs axe-core (WCAG 2 A/AA and best practices) on every tab at mobile and desktop sizes with zero violations, drops the network and checks that the feed refills with every missed ball in order, and reloads offline to confirm the service worker serves the cached scorecard.
- **Cluster (14 checks):** two Node processes share Postgres and Redis. One is elected leader, 40 clients split across both see the same gapless stream, chat posted on one instance reaches clients on the other, `/simulate` sent to the follower is forwarded to the leader, and killing the leader hands over in about a second with no gaps or duplicates and working replay. `docker compose up --build` runs the same topology in containers.

## Manual check list

1. Open the app on a phone-sized window: the score, over chips and feed update on their own about every 3 seconds.
2. DevTools, Network, Offline for 20 s, then Online: the banner shows, then the missed balls appear in order with no duplicates.
3. Log in, predict a bucket for the open over, try to predict again (rejected), wait for the over to end and watch the result and leaderboard.
4. Chat: send 6 messages quickly (the 6th is blocked with a cooldown); send abuse (blocked).
5. Ask: "who is the top scorer?" (matches the scorecard), "who will win the world cup?" (refused).
6. Admin: log in as admin and `POST /api/matches/demo/simulate` with `{ "count": 12 }`; as a fan it returns 403.
7. Bell icon: enable wicket alerts, then wait for a wicket. Install the PWA, go offline and reload: the last scorecard is still shown.

## Layout

`server/src` API, hub, engine, AI. `server/test` unit and contract tests. `web/src` the React app. `scripts` load test and icon generator.
