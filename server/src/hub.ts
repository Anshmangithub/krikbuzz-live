import type { Server } from 'node:http'
import { WebSocketServer, type WebSocket } from 'ws'
import { fanout, type BusEvents, type EventName } from './events.js'
import { matches } from './match.js'
import type { Ball } from './types.js'

interface Client {
  ws: WebSocket
  ready: boolean
  pending: Ball[]
  alive: boolean
}

const MAX_BUFFERED = 1024 * 1024
const rooms = new Map<string, Set<Client>>()

function broadcast(matchId: string, payload: unknown) {
  const room = rooms.get(matchId)
  if (!room?.size) return
  const data = JSON.stringify(payload)
  for (const c of room) {
    if (!c.ready) continue
    if (c.ws.bufferedAmount > MAX_BUFFERED) c.ws.terminate()
    else c.ws.send(data)
  }
}

function broadcastBall(ball: Ball) {
  const room = rooms.get(ball.matchId)
  if (!room?.size) return
  const data = JSON.stringify({ type: 'ball', ...ball })
  for (const c of room) {
    if (!c.ready) c.pending.push(ball)
    else if (c.ws.bufferedAmount > MAX_BUFFERED) c.ws.terminate()
    else c.ws.send(data)
  }
}

async function onConnect(ws: WebSocket, matchId: string, since: number | null) {
  const client: Client = { ws, ready: false, pending: [], alive: true }
  let room = rooms.get(matchId)
  if (!room) rooms.set(matchId, (room = new Set()))
  room.add(client)

  ws.on('pong', () => (client.alive = true))
  ws.on('message', () => {})
  ws.on('close', () => {
    room!.delete(client)
    if (!room!.size) rooms.delete(matchId)
  })
  ws.on('error', () => ws.terminate())

  let lastSent = matches.lastSeq(matchId)
  const hello = { type: 'hello', matchId, lastSeq: lastSent, replay: since !== null }
  ws.send(JSON.stringify(hello))

  if (since !== null) {
    const missed = await matches.ballsSince(matchId, since)
    lastSent = since
    for (const b of missed) {
      ws.send(JSON.stringify({ type: 'ball', ...b }))
      lastSent = b.seq
    }
    for (const b of client.pending) {
      if (b.seq > lastSent) {
        ws.send(JSON.stringify({ type: 'ball', ...b }))
        lastSent = b.seq
      }
    }
  }
  client.pending = []
  client.ready = true
  ws.send(JSON.stringify({ type: 'ready', lastSeq: lastSent }))
}

const forwarders: { [K in EventName]?: (e: BusEvents[K][0]) => unknown } = {
  commentary: e => ({ type: 'commentary', seq: e.seq, text: e.text }),
  chat: e => ({ type: 'chat', message: e.message }),
  leaderboard: e => ({ type: 'leaderboard', leaderboard: e.leaderboard }),
  summary: e => ({ type: 'summary', innings: e.innings, summary: e.summary, highlights: e.highlights }),
  overStart: e => ({ type: 'overStart', innings: e.innings, over: e.over }),
  overEnd: e => ({ type: 'overEnd', innings: e.innings, over: e.over })
}

export function attachHub(server: Server) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096, perMessageDeflate: false })

  server.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url ?? '', 'http://x')
    if (url.pathname !== '/ws') return socket.destroy()
    const matchId = url.searchParams.get('matchId') ?? 'demo'
    const raw = url.searchParams.get('since')
    const since = raw === null || raw === '' ? null : Math.max(0, Math.floor(Number(raw)))
    wss.handleUpgrade(req, socket, head, ws => {
      if (!matches.has(matchId)) return ws.close(4404, 'match not found')
      if (since !== null && Number.isNaN(since)) return ws.close(4400, 'bad since')
      onConnect(ws, matchId, since).catch(() => ws.terminate())
    })
  })

  fanout.on('ball', broadcastBall)
  for (const [name, fn] of Object.entries(forwarders)) {
    fanout.on(name as EventName, (e: any) => broadcast(e.matchId, (fn as any)(e)))
  }

  const heartbeat = setInterval(() => {
    for (const room of rooms.values()) {
      for (const c of room) {
        if (!c.alive) c.ws.terminate()
        else {
          c.alive = false
          c.ws.ping()
        }
      }
    }
  }, 20000)
  heartbeat.unref()

  return {
    close: () => {
      clearInterval(heartbeat)
      for (const room of rooms.values()) for (const c of room) c.ws.terminate()
      rooms.clear()
      wss.close()
    },
    clients: () => [...rooms.values()].reduce((n, r) => n + r.size, 0)
  }
}
