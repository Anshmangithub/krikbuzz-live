import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import Fastify from 'fastify'
import cors from '@fastify/cors'
import fastifyStatic from '@fastify/static'
import { ZodError } from 'zod'
import { askRoutes } from './ask.js'
import { authRoutes } from './auth.js'
import { chatRoutes } from './chat.js'
import { cluster } from './cluster.js'
import { matchRoutes } from './matchRoutes.js'
import { predictionRoutes } from './predictions.js'
import { pushRoutes } from './push.js'
import { summaryRoutes } from './summary.js'

const webDist = fileURLToPath(new URL('../../web/dist', import.meta.url))

export async function buildApp() {
  const app = Fastify({ logger: false, bodyLimit: 64 * 1024, trustProxy: true })
  await app.register(cors, { origin: true })

  app.addHook('onSend', async (_req, reply) => {
    reply.header('x-content-type-options', 'nosniff')
    reply.header('referrer-policy', 'no-referrer')
    reply.header('x-frame-options', 'DENY')
  })

  app.setErrorHandler((err: any, _req, reply) => {
    if (err instanceof ZodError) {
      return reply.code(400).send({ error: 'invalid request', issues: err.issues.map(i => i.message) })
    }
    const status = err.statusCode && err.statusCode < 500 ? err.statusCode : 500
    if (status === 500) console.error(err)
    reply.code(status).send({ error: status === 500 ? 'internal error' : err.message })
  })

  app.get('/api/health', async () => ({ status: 'ok' }))
  app.get('/api/cluster', async () => ({ leader: cluster.isLeader(), clustered: cluster.clustered() }))
  await app.register(authRoutes)
  await app.register(matchRoutes)
  await app.register(predictionRoutes)
  await app.register(chatRoutes)
  await app.register(askRoutes)
  await app.register(summaryRoutes)
  await app.register(pushRoutes)

  if (existsSync(webDist)) {
    await app.register(fastifyStatic, { root: webDist, wildcard: false })
    app.get('/*', (req, reply) => {
      if (req.url.startsWith('/api/')) return reply.code(404).send({ error: 'not found' })
      return reply.sendFile('index.html')
    })
  }
  return app
}
