# 🏏 Krikbuzz Live

**A real-time cricket match centre with live scores, AI commentary, predictions, fan chat, and interactive match insights.**

Krikbuzz Live brings everything about a cricket match into one place. Follow every ball in real time, read AI-generated commentary, predict over scores, compete on leaderboards, chat with other fans, and ask questions about the ongoing match.

The project includes a built-in match simulator that keeps the `demo` match running continuously, generating a new ball approximately every 3 seconds.

## ✨ Features

- **Live Scoreboard:** Follow live scores, wickets, overs, and match progress.
- **Ball-by-Ball Updates:** Get every delivery instantly through WebSockets.
- **AI Commentary:** Generate context-aware commentary using Groq or Gemini.
- **Over Predictions:** Predict the total runs in an over and earn points.
- **Live Leaderboard:** Compete with other fans based on prediction accuracy.
- **Fan Chat:** Chat with other users with built-in spam and abuse protection.
- **Ask the Match:** Ask questions about scores, players, wickets, boundaries, and match statistics.
- **AI Match Summaries:** Get summaries of innings with important highlights.
- **Wicket Notifications:** Receive browser push notifications when a wicket falls.
- **Offline Support:** Access the last cached scorecard even without an internet connection.
- **Admin Controls:** Manage match simulation through protected admin endpoints.
- **Responsive PWA:** Works across desktop and mobile devices.

## 🛠️ Tech Stack

| Area | Technologies |
|---|---|
| Frontend | React, TypeScript, Vite |
| Styling | Tailwind CSS |
| Backend | Node.js 22, Fastify |
| Real-time Communication | WebSockets (`ws`) |
| Database | PostgreSQL |
| Distributed System | Redis, PostgreSQL advisory locks |
| AI Integration | Groq, Gemini |
| Authentication | JWT |
| Testing | Unit Tests, Contract Tests, Playwright, axe-core |
| Deployment | Docker, Docker Compose |
| PWA | Service Workers, Web Push |

## 🚀 Getting Started

### Prerequisites

Make sure you have the following installed:

- Node.js 22 or later
- npm
- Docker (optional, for running the clustered setup)

### 1. Clone the repository

```bash
git clone <your-repository-url>
cd krikbuzz-live
```

### 2. Install dependencies

```bash
npm install
```

### 3. Start the database

```bash
npm run db
```

This starts the embedded PostgreSQL database on port `54329`.

If you already have PostgreSQL, you can skip this step and configure your own `DATABASE_URL`.

### 4. Configure environment variables

```bash
cp .env.example .env
```

Update your `.env` file with the required configuration.

For AI features, add either:

```env
GROQ_API_KEY=your_groq_api_key
```

or

```env
GEMINI_API_KEY=your_gemini_api_key
```

The application works even without an AI API key. It automatically uses built-in deterministic logic for commentary, moderation, and match questions.

For admin access, configure:

```env
ADMIN_EMAIL=admin@krikbuzz.live
ADMIN_PASSWORD=your_admin_password
```

Development defaults are provided automatically. Production requires explicit admin credentials.

### 5. Start the application

Start the backend, WebSocket server, and match simulator:

```bash
npm run dev
```

In another terminal, start the frontend:

```bash
npm run dev:web
```

Open the application:

**http://localhost:5173**

## 🏗️ System Architecture

Krikbuzz Live uses a real-time event-driven architecture.

```text
                 React + Vite Frontend
                          |
                    HTTP / WebSocket
                          |
                  Fastify API Server
                          |
              +-----------+-----------+
              |           |           |
           Match       Prediction     AI
           Engine       Engine       Services
              |           |           |
              +-----------+-----------+
                          |
                      PostgreSQL
                          |
                    Redis Pub/Sub
                   (Cluster Mode)
```

### How the application works

1. The match simulator generates cricket deliveries.
2. Each delivery is assigned a unique, increasing sequence number.
3. The ball is immediately broadcast to connected users through WebSockets.
4. The database stores the delivery and updated match information asynchronously.
5. AI commentary is generated separately and sent to users when ready.
6. Fans can submit predictions, chat, and ask questions about the match.
7. When an over finishes, predictions are evaluated and leaderboard scores are updated.

## ⚡ Real-Time Match Updates

The application uses WebSockets to deliver match updates without requiring users to refresh the page.

Every ball receives a unique `seq` number, which helps maintain the correct delivery order.

### Handling reconnections

If a user loses their internet connection, the application remembers the last ball they received.

When they reconnect:

1. The client sends its last received sequence number.
2. The server retrieves all missing deliveries.
3. New deliveries are temporarily buffered during replay.
4. Missing deliveries are sent in the correct order.
5. Duplicate deliveries are removed.
6. Live updates resume normally.

This ensures users don't miss balls or receive duplicate events after reconnecting.

### Performance

The real-time broadcasting system was tested locally with 50 WebSocket clients.

- Maximum fan-out spread: 14 ms.
- Tested client disconnections and reconnections.
- Successfully replayed missed deliveries for 25 reconnecting clients.
- Ball broadcasting does not wait for database writes or AI responses.

## 🤖 AI Features

Krikbuzz Live uses LLMs to improve the match experience while keeping cricket statistics accurate.

### 1. AI Commentary

Instead of making an AI request for every ball, the simulator plans an innings in advance.

The system generates commentary for the entire innings in a single LLM request.

Every generated commentary line is checked against the actual delivery data.

- Numbers must match the delivery.
- Player names must belong to the actual players involved.
- Invalid commentary is replaced with a data-driven template.
- AI failures never interrupt live score updates.

### 2. Ask the Match

Fans can ask questions such as:

- Who is the top scorer?
- What is the current score?
- How many wickets have fallen?
- Who is bowling?
- How many boundaries have been scored?

The system uses a predefined catalogue of supported questions and retrieves answers from stored match data.

The LLM only helps explain the retrieved information. It cannot independently invent match statistics.

Questions about unrelated matches, future events, or unsupported information receive an appropriate refusal.

### 3. AI Moderation

Fan chat messages pass through two moderation layers:

- A local text filter that detects abusive language, including modified spellings and repeated characters.
- An optional LLM-based moderation check.

If the AI service is unavailable, the local moderation system continues protecting the chat.

Blocked messages are never stored in the database.

## 🎯 Prediction System

Fans can predict how many runs will be scored in an upcoming over.

Available prediction options:

| Prediction | Runs |
|---|---|
| 0–5 | Low scoring over |
| 6–10 | Medium scoring over |
| 11+ | High scoring over |

### Scoring rules

- Correct prediction: **10 points**
- Adjacent prediction: **3 points**
- Incorrect prediction: **0 points**

Each user can submit only one prediction per over.

Predictions automatically lock when the first ball of the over is bowled. Once the over finishes, the system evaluates predictions and updates the leaderboard.

## 💬 Fan Chat

Users can interact with other cricket fans through live chat.

Chat protection includes:

- Maximum 5 messages per 10 seconds per user.
- Automatic rate limiting.
- Spam and abusive-language detection.
- LLM-based moderation when configured.
- Blocked messages are not saved.

API responses:

- `429`: Message rate limit exceeded.
- `422`: Message rejected by moderation.

## 📡 API Endpoints

### Authentication

| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/auth/signup` | Register a new fan |
| POST | `/api/auth/login` | Log in and receive a JWT |

### Matches

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/health` | Check server health |
| GET | `/api/matches` | Get available matches |
| GET | `/api/matches/:id` | Get match details and scorecard |
| GET | `/api/matches/:id/balls?since=:seq` | Retrieve missed deliveries |

### Real-Time Updates

| Method | Endpoint | Description |
|---|---|---|
| WS | `/ws?matchId=:id&since=:seq` | Subscribe to live match updates |

Supported WebSocket events include:

`hello`, `ball`, `ready`, `commentary`, `chat`, `leaderboard`, `summary`, `overStart`, and `overEnd`.

### Predictions and Leaderboard

| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/matches/:id/predictions` | Submit an over prediction |
| GET | `/api/matches/:id/leaderboard` | Get ranked fans |

Prediction request:

```json
{
  "innings": 1,
  "over": 2,
  "bucket": "6-10"
}
```

### Chat and AI

| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/matches/:id/chat` | Send a chat message |
| POST | `/api/matches/:id/ask` | Ask a question about the match |
| GET | `/api/matches/:id/summaries` | Get innings summaries |

Ask request:

```json
{
  "question": "Who is the top scorer?"
}
```

### Admin and Notifications

| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/matches/:id/simulate` | Generate additional balls (admin only) |
| POST | `/api/push/subscribe` | Subscribe to wicket notifications |

## 📈 Scaling to 100,000 Fans

The application includes a distributed architecture designed to support multiple server instances.

### Current architecture

- Multiple Node.js instances can run simultaneously.
- Redis Pub/Sub distributes events across instances.
- PostgreSQL advisory locks elect one instance as the leader.
- Only the leader runs match simulation, AI commentary, and prediction scoring.
- Fans connected to different instances receive the same match updates.

### Potential bottlenecks and improvements

| Bottleneck | Improvement |
|---|---|
| Large number of WebSocket connections | Run multiple instances |
| Frequent reconnects | Replay from memory with exponential backoff and jitter |
| Database write load | Batch chat inserts |
| Leaderboard queries | Cache leaderboard results |
| Chat rate limiting | Move rate limiter to Redis |
| AI API limits | Track quotas and use automatic model fallback |

The system also supports disabling AI commentary:

```env
LLM_COMMENTARY=off
```

This switches commentary to deterministic templates.

## 🧪 Testing

The project includes unit tests, API contract tests, browser end-to-end tests, and distributed-system tests.

Run the test suites using:

```bash
# Unit and contract tests
npm test

# Browser end-to-end tests
npm run e2e

# Multi-instance cluster tests
npm run cluster-test

# WebSocket load test
npm run loadtest -- ws://localhost:3000 50 30
```

### Test Coverage

| Test Suite | Coverage |
|---|---|
| Unit & Contract | 79 tests |
| Browser E2E | 29 checks |
| Cluster | 14 checks |

**Important scenarios covered:**

- Cricket scoring and scorecard calculations.
- Prediction locking, duplicate prevention, and scoring.
- Chat moderation and rate limiting.
- AI response validation and unsupported questions.
- WebSocket event ordering and missed-ball replay.
- Concurrent users and reconnect handling.
- Multi-instance event synchronization.
- Leader election and automatic failover.
- Accessibility checks using axe-core.
- Offline PWA functionality.

## 🔍 Manual Testing

You can verify the main application features using these steps:

1. Open the application and watch the scoreboard update automatically every 3 seconds.
2. Disconnect your internet using DevTools and reconnect after 20 seconds. Check whether missed balls appear in the correct order.
3. Create an account and submit a prediction for the current over.
4. Try submitting another prediction for the same over. It should be rejected.
5. Send multiple chat messages quickly and verify that rate limiting works.
6. Send an abusive message and check that moderation blocks it.
7. Ask the match questions such as "Who is the top scorer?"
8. Ask an unrelated question such as "Who will win the World Cup?" and verify that the system refuses to guess.
9. Log in as an admin and test the simulation endpoint:

```bash
POST /api/matches/demo/simulate
```

Request body:

```json
{
  "count": 12
}
```

10. Enable wicket notifications and verify that browser notifications work.
11. Install the PWA, disconnect the internet, and reload the application to check the cached scorecard.

## 🐳 Production & Docker

Build and start the production application:

```bash
npm run build
npm start
```

The production server serves the API, WebSocket connections, and built frontend from a single port.

For the distributed Docker setup:

```bash
docker compose up --build
```

This starts:

- Two application instances.
- PostgreSQL.
- Redis.

The application instances are available on ports `3001` and `3002`.

## 📁 Project Structure

```text
krikbuzz-live/
│
├── server/
│   ├── src/
│   │   ├── API routes
│   │   ├── WebSocket hub
│   │   ├── Match engine
│   │   └── AI services
│   │
│   └── test/
│       └── Unit and contract tests
│
├── web/
│   └── src/
│       └── React application
│
├── scripts/
│   ├── Load testing
│   └── Icon generation
│
├── docker-compose.yml
├── package.json
└── README.md
```

## 💡 Project Highlights

Krikbuzz Live is built around a few important engineering ideas:

- Real-time communication using WebSockets.
- Reliable event ordering and missed-event recovery.
- AI-generated commentary with strict data validation.
- Database-backed prediction and leaderboard systems.
- Secure chat with rate limiting and moderation.
- Distributed event handling using Redis Pub/Sub.
- Leader election and automatic failover.
- Offline-first PWA support.
- Comprehensive testing across frontend, backend, and distributed infrastructure.

**Built with TypeScript, React, Node.js, PostgreSQL, Redis, and AI.**