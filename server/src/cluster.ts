import { randomUUID } from 'node:crypto'
import { Redis } from 'ioredis'
import type { PoolClient } from 'pg'
import { config } from './config.js'
import { pool } from './db.js'
import { bus, EVENT_NAMES, fanout, type EventName } from './events.js'
import { matches } from './match.js'

const CHANNEL = 'krik:events'
const COMMANDS = 'krik:cmd'
const LOCK_KEY = 7301
const instanceId = randomUUID()

interface Handlers {
  onLead: () => void | Promise<void>
  onFollow: () => void
}

let publisher: Redis | null = null
let leader = false

export const cluster = {
  isLeader: () => leader,
  clustered: () => publisher !== null,
  forwardSimulate(matchId: string, count: number) {
    publisher?.publish(COMMANDS, JSON.stringify({ type: 'simulate', matchId, count }))
  }
}

function bridgeLocal() {
  for (const name of EVENT_NAMES) bus.on(name, (e: any) => fanout.emit(name, e))
}

function bridgeRedis(url: string) {
  const pub = new Redis(url, { maxRetriesPerRequest: null })
  const sub = pub.duplicate()
  publisher = pub
  for (const name of EVENT_NAMES) {
    bus.on(name, (e: any) => {
      pub.publish(CHANNEL, JSON.stringify({ o: instanceId, n: name, e })).catch(() => {})
    })
  }
  sub.subscribe(CHANNEL, COMMANDS).catch(err => console.error('redis subscribe failed', err))
  sub.on('message', (channel, raw) => {
    const msg = JSON.parse(raw)
    if (channel === COMMANDS) {
      if (leader && msg.type === 'simulate') for (let i = 0; i < msg.count; i++) matches.bowl(msg.matchId)
      return
    }
    const name = msg.n as EventName
    if (msg.o !== instanceId) {
      if (name === 'ball') matches.ingest(msg.e)
      if (name === 'commentary') matches.applyCommentary(msg.e.matchId, msg.e.seq, msg.e.text)
    }
    fanout.emit(name, msg.e)
  })
}

export async function startCluster(handlers: Handlers) {
  if (!config.redisUrl) {
    bridgeLocal()
    leader = true
    await handlers.onLead()
    return
  }
  bridgeRedis(config.redisUrl)

  let held = null as PoolClient | null
  const lose = () => {
    if (!leader) return
    leader = false
    held?.release(true)
    held = null
    handlers.onFollow()
  }

  const tick = async () => {
    try {
      if (leader && held) {
        await held.query('select 1')
        return
      }
      const client = await pool.connect()
      client.on('error', lose)
      const { rows } = await client.query('select pg_try_advisory_lock($1) as ok', [LOCK_KEY])
      if (!rows[0].ok) {
        client.release()
        return
      }
      held = client
      await matches.init()
      leader = true
      await handlers.onLead()
    } catch {
      lose()
    }
  }
  await tick()
  setInterval(tick, 3000).unref()
}
