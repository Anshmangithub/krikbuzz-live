import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import WebSocket from 'ws'
import { buildApp } from '../src/app.js'
import { startCluster } from '../src/cluster.js'
import { migrate, pool } from '../src/db.js'
import { attachHub } from '../src/hub.js'
import { matches } from '../src/match.js'
import { resetDb } from './helpers.js'

let app: FastifyInstance
let hub: ReturnType<typeof attachHub>
let base = ''

beforeAll(async () => {
  await migrate()
  await resetDb()
  await matches.init()
  app = await buildApp()
  await app.ready()
  hub = attachHub(app.server)
  await startCluster({ onLead: () => {}, onFollow: () => {} })
  await app.listen({ port: 0, host: '127.0.0.1' })
  const addr = app.server.address() as { port: number }
  base = `ws://127.0.0.1:${addr.port}`
})

afterAll(async () => {
  hub.close()
  await app.close()
  await matches.flush('demo')
  await pool.end()
})

interface Client {
  ws: WebSocket
  balls: any[]
  messages: any[]
  times: Map<number, number>
  ready: Promise<void>
}

function open(query: string): Client {
  const ws = new WebSocket(`${base}/ws?${query}`)
  const c: Client = { ws, balls: [], messages: [], times: new Map(), ready: undefined as any }
  c.ready = new Promise((resolve, reject) => {
    ws.on('error', reject)
    ws.on('message', raw => {
      const m = JSON.parse(raw.toString())
      c.messages.push(m)
      if (m.type === 'ball') {
        c.balls.push(m)
        c.times.set(m.seq, performance.now())
      }
      if (m.type === 'ready') resolve()
    })
  })
  return c
}

const until = async (fn: () => boolean, ms = 3000) => {
  const end = Date.now() + ms
  while (!fn() && Date.now() < end) await new Promise(r => setTimeout(r, 5))
  expect(fn()).toBe(true)
}

describe('websocket hub', () => {
  it('rejects unknown matches', async () => {
    const ws = new WebSocket(`${base}/ws?matchId=nope`)
    const code = await new Promise(r => ws.on('close', c => r(c)))
    expect(code).toBe(4404)
  })

  it('streams live balls with increasing seq and type ball', async () => {
    const c = open('matchId=demo')
    await c.ready
    for (let i = 0; i < 5; i++) matches.bowl('demo')
    await until(() => c.balls.length === 5)
    expect(c.balls.every(b => b.type === 'ball')).toBe(true)
    expect(c.balls.map(b => b.seq)).toEqual([1, 2, 3, 4, 5])
    c.ws.close()
  })

  it('replays every missed ball in order before live ones on reconnect', async () => {
    for (let i = 0; i < 10; i++) matches.bowl('demo')
    const c = open('matchId=demo&since=7')
    await c.ready
    matches.bowl('demo')
    matches.bowl('demo')
    await until(() => c.balls.length === 10)
    expect(c.balls.map(b => b.seq)).toEqual([8, 9, 10, 11, 12, 13, 14, 15, 16, 17])
    const ready = c.messages.findIndex(m => m.type === 'ready')
    const lastReplay = c.messages.findIndex(m => m.type === 'ball' && m.seq === 15)
    expect(lastReplay).toBeLessThan(ready)
    c.ws.close()
  })

  it('never drops or reorders balls arriving during replay', async () => {
    const since = matches.lastSeq('demo') - 3
    const timer = setInterval(() => matches.bowl('demo'), 1)
    const c = open(`matchId=demo&since=${since}`)
    await c.ready
    await new Promise(r => setTimeout(r, 60))
    clearInterval(timer)
    const last = matches.lastSeq('demo')
    await until(() => c.balls.at(-1)?.seq === last)
    const seqs = c.balls.map(b => b.seq)
    expect(seqs).toEqual(Array.from({ length: last - since }, (_, i) => since + 1 + i))
    c.ws.close()
  })

  it('delivers each ball to 50 clients within one second', async () => {
    const clients = Array.from({ length: 50 }, () => open('matchId=demo'))
    await Promise.all(clients.map(c => c.ready))
    const start = matches.lastSeq('demo')
    const sent = new Map<number, number>()
    for (let i = 0; i < 5; i++) {
      const b = matches.bowl('demo')
      sent.set(b.seq, performance.now())
      await new Promise(r => setTimeout(r, 20))
    }
    await until(() => clients.every(c => c.balls.length === 5))
    let worst = 0
    for (const c of clients) {
      expect(c.balls.map(b => b.seq)).toEqual([...sent.keys()])
      for (const [seq, t] of c.times) worst = Math.max(worst, t - sent.get(seq)!)
    }
    expect(start).toBeGreaterThan(0)
    expect(worst).toBeLessThan(1000)
    clients.forEach(c => c.ws.close())
  })

  it('pushes commentary updates keyed by seq without blocking balls', async () => {
    const c = open('matchId=demo')
    await c.ready
    const b = matches.bowl('demo')
    matches.setCommentary('demo', b.seq, 'Test line')
    await until(() => c.messages.some(m => m.type === 'commentary' && m.seq === b.seq))
    c.ws.close()
  })
})
