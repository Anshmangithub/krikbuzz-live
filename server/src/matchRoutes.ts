import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { requireRole } from './auth.js'
import { cluster } from './cluster.js'
import { matches } from './match.js'
import { firstOpen } from './predictions.js'

const since = z.object({ since: z.coerce.number().int().min(0).default(0) })
const simulate = z.object({ count: z.coerce.number().int().min(1).max(120).default(1) }).default({ count: 1 })

export async function matchRoutes(app: FastifyInstance) {
  app.get('/api/matches', async () => ({ matches: matches.list() }))

  app.get('/api/matches/:id', async req => {
    const { id } = req.params as { id: string }
    const snap = matches.snapshot(id)
    return {
      ...snap,
      recent: await matches.ballsSince(id, Math.max(0, snap.lastSeq - 40)),
      prediction: firstOpen(snap.position, matches.info(id).overs)
    }
  })

  app.get('/api/matches/:id/balls', async req => {
    const { id } = req.params as { id: string }
    const { since: from } = since.parse(req.query)
    return { balls: await matches.ballsSince(id, from) }
  })

  app.post('/api/matches/:id/simulate', { preHandler: requireRole('admin') }, async (req, reply) => {
    const { id } = req.params as { id: string }
    matches.info(id)
    const { count } = simulate.parse(req.body ?? {})
    if (cluster.clustered() && !cluster.isLeader()) {
      cluster.forwardSimulate(id, count)
      return reply.code(202).send({ generated: count, forwarded: true, lastSeq: matches.lastSeq(id) })
    }
    for (let i = 0; i < count; i++) matches.bowl(id)
    return { generated: count, lastSeq: matches.lastSeq(id) }
  })
}
