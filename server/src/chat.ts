import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { authenticate } from './auth.js'
import { pool } from './db.js'
import { bus, type ChatMessage } from './events.js'
import { matches } from './match.js'
import { moderate } from './moderation.js'
import { SlidingWindow } from './ratelimit.js'

const limiter = new SlidingWindow(5, 10000)
const body = z.object({ text: z.string().trim().min(1).max(300) })
const history = z.object({ limit: z.coerce.number().int().min(1).max(100).default(50) })

function toMessage(r: any): ChatMessage {
  return {
    id: Number(r.id),
    userId: r.user_id,
    name: r.name,
    text: r.text,
    createdAt: new Date(r.created_at).toISOString()
  }
}

export async function chatRoutes(app: FastifyInstance) {
  app.post('/api/matches/:id/chat', { preHandler: authenticate }, async (req, reply) => {
    const { id } = req.params as { id: string }
    matches.info(id)
    const user = req.user!

    const gate = limiter.hit(user.id)
    if (!gate.ok) {
      const seconds = Math.max(1, Math.ceil(gate.retryAfterMs / 1000))
      return reply
        .code(429)
        .header('retry-after', String(seconds))
        .send({ error: 'too many messages, slow down', retryAfter: seconds })
    }

    const { text } = body.parse(req.body)
    const verdict = await moderate(text)
    if (!verdict.allowed) {
      return reply.code(422).send({ error: 'message blocked by moderation', reason: verdict.reason })
    }

    const { rows } = await pool.query(
      `insert into chat_messages (match_id, user_id, name, text) values ($1, $2, $3, $4) returning *`,
      [id, user.id, user.name, text]
    )
    const message = toMessage(rows[0])
    bus.emit('chat', { matchId: id, message })
    return reply.code(201).send({ message })
  })

  app.get('/api/matches/:id/chat', async req => {
    const { id } = req.params as { id: string }
    matches.info(id)
    const { limit } = history.parse(req.query)
    const { rows } = await pool.query(
      'select * from chat_messages where match_id = $1 order by id desc limit $2',
      [id, limit]
    )
    return { messages: rows.reverse().map(toMessage) }
  })
}
