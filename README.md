# Krikbuzz Live

A real-time cricket match centre: live scoreboard, ball-by-ball feed with AI commentary, over predictions with a live leaderboard, fan chat with AI moderation, and "Ask the match". A simulator keeps the `demo` match live forever (a ball every 3 seconds).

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

## How it works

**Data model.** Every delivery is a row `(match_id, seq)` with innings, over, legal flag, runs, extras, wicket info and the running score after the ball. `seq` is assigned in memory and is gapless per match; the database write is queued in order and never sits on the fan-out path. Overs count legal balls only (wides and no-balls do not advance the over). The demo plays 5-over innings, two per game, and loops: innings numbers and `seq` keep increasing forever.

**How a reconnecting fan gets missed balls.** The client keeps the last `seq` it saw and reconnects to `/ws?since=<seq>`. The server registers the socket as *not ready*, reads every ball after `seq` (memory window, falling back to Postgres) and sends them in order. Balls that go live during the replay are buffered for that socket, then flushed after the replay with anything `<= lastSent` dropped. Only then is the socket marked ready and sent `ready`. No gaps, no reordering, no duplicates; the client also ignores any `seq` it already has.

**Realtime path.** A ball is appended in memory, serialized once, and written to every socket in the match room, in the same tick. Postgres, commentary and scoring all happen after that. Measured locally with 50 clients: max fan-out spread 14 ms, with a mid-test drop and replay of 25 clients (`node scripts/loadtest.mjs ws://host 50 30`).

**Predictions.** Fans predict the runs bucket of an over; the over locks the moment its first ball is bowled (server position, re-checked after the insert so a race cannot sneak in). `unique (user, match, innings, over)` makes double predictions impossible even under concurrent requests. When an over ends it is scored once (`points is null` guard): 10 for the right bucket, 3 for the adjacent one. The leaderboard is pushed over the socket.

**Chat.** Sliding-window limiter (5 per 10 s per user, 429 with `Retry-After`), then moderation: a normalising local filter (leetspeak, repeated letters, spaced letters) plus an LLM check; if the LLM is down it fails closed on the local filter. Blocked messages are never stored and return 422.

**How the AI is stopped from inventing stats.**
- Commentary is generated from one ball's JSON only. The output is validated: every number must appear in that JSON, number words must match, and player names must be the batter, bowler or dismissed player. Anything else is replaced by a template line built from the same data. Generation is asynchronous behind a small queue with a circuit breaker, so the ball is already on every screen before commentary arrives as a separate `commentary` message.
- "Ask the match" never lets the model recall numbers. A router picks from a fixed catalogue of queries (top scorer, score, bowlers, player stats, wickets, boundaries, extras, chase, prediction leaders), the server runs them against stored data, and the model may only phrase the returned facts. A grounding check rejects any answer containing a number or name not in those facts and falls back to a template. Questions outside the catalogue (the future, other matches, history, prompt injection) get an explicit refusal.
- Innings summaries use the same facts-only plus validation approach.

**What breaks first at 100,000 fans.**
1. One Node process holding all sockets: memory per socket and the per-ball send loop, then the event loop. Mitigation already built: serialize once, no per-socket work beyond `send`, buffered-amount guard, `REDIS_URL` runs N instances that share events over Redis pub/sub, with one leader (Postgres advisory lock) running the simulator, scoring and AI.
2. The 3-second thundering herd of HTTP reads and reconnect storms: snapshots are tiny, clients back off with jitter, and `since` replay is served from memory.
3. Postgres: chat writes and leaderboard queries. Next steps are batching chat inserts, caching the leaderboard for a second, and moving the chat rate limiter to Redis (it is per instance today).
4. LLM quota: free Groq keys allow about 100 requests per model per day. Limits are tracked per model from the response headers, moderation, summaries and Ask keep a protected reserve, and commentary calls the model for notable balls only (`LLM_COMMENTARY=notable|all|off`). Every other ball, and every call once the quota is gone, gets a template line built from the same ball data.

## Tests

```bash
npm test   # needs the database from `npm run db`
```

Unit tests: scoring engine and scorecard maths, prediction rules, rate limiter, moderation filter, grounding validators. Contract tests: auth and roles, matches and replay, predictions (locking, duplicates, races, scoring), chat (422, 429), Ask (answers and refusals), WebSocket hub (ordering, replay during live traffic, 50 clients under 1 s).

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
