# Architecture

## Diagram

```mermaid
flowchart LR
  subgraph Clients
    W[Web app / PWA<br/>React + Vite]
  end
  subgraph "App instance (Node 22, Fastify + ws)"
    API[REST API<br/>auth, matches, predictions, chat, ask]
    HUB[WebSocket hub<br/>rooms per match]
    ENG[Match engine<br/>plan, scorecard, in-memory ball window]
    SIM[Simulator<br/>leader only]
    AI[AI services<br/>commentary, moderation, Ask, summaries]
  end
  PG[(Postgres<br/>users, balls, predictions, chat,<br/>summaries, push, kv)]
  R[(Redis pub/sub<br/>optional, 2+ instances)]
  LLM[Groq / Gemini]

  W -- HTTPS --> API
  W <-- WebSocket /ws?since=seq --> HUB
  SIM --> ENG
  ENG -- ball event --> HUB
  ENG -- queued insert --> PG
  API --> PG
  AI --> LLM
  ENG -- plan event --> AI
  AI -- commentary event --> HUB
  HUB <-. fan-out events .-> R
```

## Life of a ball

1. The simulator (running on the leader instance only) asks the engine for the next delivery. The engine plans a whole innings ahead (`plan` event), so the AI can write commentary for every delivery with one request.
2. The engine assigns the next `seq`, updates the in-memory ball window and the running score, and emits `ball`.
3. The hub serializes the message once and writes it to every socket in the match room in the same tick. The Postgres insert is queued separately and never sits on this path.
4. Scoring, wicket push, and commentary react to the same events after the fan-out. Commentary arrives later as a `commentary` message keyed by `seq`.

## Reconnect and replay

The client keeps its last `seq` and connects to `/ws?matchId&since=<seq>`. The socket is registered as not ready, every ball after `seq` is read (memory window, then Postgres for older gaps) and sent in order, balls that went live during the replay are buffered per socket and flushed with anything already sent dropped, then `ready` is sent. Clients also ignore a `seq` they already hold.

## Scale-out

With `REDIS_URL` set, every event published on an instance goes through Redis and is delivered to the hubs of all instances. One instance holds a Postgres advisory lock and is the leader: it runs the simulator, scoring and AI. Followers keep their in-memory window current by ingesting ball events. If the leader dies its connection closes, the lock is released and a follower takes over (measured about one second). Table creation is also serialized with an advisory lock so instances can start together.

## Data model

| Table | Key | Notes |
|---|---|---|
| `users` | `id uuid` | unique `email`, scrypt `password_hash`, `role` in (`fan`, `admin`) |
| `matches` | `id text` | `demo` is seeded; `overs`, teams |
| `balls` | `(match_id, seq)` | innings, over, ball, legal flag, batter, bowler, runs, extras, extra type, wicket fields, `commentary`, and the running score after the ball (`total_runs`, `total_wickets`, `total_balls`, `target`) |
| `predictions` | `id` | `unique (user_id, match_id, innings, over)`, bucket in (`0-5`, `6-10`, `11+`), `points` null until the over is scored |
| `chat_messages` | `id` | per match, indexed by `(match_id, id desc)` |
| `summaries` | `(match_id, innings)` | AI innings summary and 3 highlights |
| `push_subscriptions` | `endpoint` | Web Push |
| `kv` | `key` | generated VAPID keys |

Overs are counted on legal balls only. Innings numbers and `seq` increase forever because the demo loops.

## Trade-offs

- **Storing the running score on every ball** duplicates data, but replay and the scoreboard become a read with no recomputation, and the scorecard is correct to the ball even after a reconnect.
- **In-memory ball window plus Postgres.** Fan-out and replay come from memory. The cost is that the leader owns the state; a new leader reloads from Postgres, so a ball emitted but not yet persisted at the moment of a crash can be lost.
- **Planning an innings ahead** lets one LLM request cover every ball and keeps AI commentary inside a free quota. It only applies to simulated balls. Real balls would need per-ball generation, which the grounding checks already support.
- **Grounding over fluency.** Commentary, Ask and summaries are validated against the data they were built from and fall back to templates, so the app never shows an invented number even if the model is wrong or the quota is gone.
- **Ask uses a fixed query catalogue.** The model routes and phrases but never recalls numbers. This limits what can be asked and refuses the rest.
- **Predictions are open for any not-yet-started over**, not only the next one. The lock is enforced on the server and re-checked after the insert, so a race cannot slip through.
- **Rate limits are per instance** (chat, Ask, login). Correct for one instance; with several they should move to Redis.
- **One deployable.** The API serves the built SPA, so there is a single URL and no CORS surface, at the cost of scaling the static files with the API.
- **Embedded Postgres for local dev** avoids needing Docker, but production uses a managed Postgres.

## What breaks first at 100,000 fans

1. The socket count on one Node process (memory and the per-ball send loop). Fix: more instances behind Redis, already built and tested for two.
2. Reconnect storms after a deploy or network blip. Mitigated by jittered backoff and memory-served replay.
3. Postgres write rate for chat and leaderboard reads: batch inserts, cache the leaderboard for a second, move rate limits to Redis.
4. LLM quota and latency: already isolated from the feed, with templates as the fallback.
