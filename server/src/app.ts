import Fastify from 'fastify'
import cors from '@fastify/cors'
import { ZodError } from 'zod'
import { authRoutes } from './auth.js'
import { matchRoutes } from './matchRoutes.js'

export async function buildApp() {
  const app = Fastify({ logger: false, bodyLimit: 64 * 1024 })
  await app.register(cors, { origin: true })

  app.setErrorHandler((err: any, _req, reply) => {
    if (err instanceof ZodError) {
      return reply.code(400).send({ error: 'invalid request', issues: err.issues.map(i => i.message) })
    }
    const status = err.statusCode && err.statusCode < 500 ? err.statusCode : 500
    if (status === 500) console.error(err)
    reply.code(status).send({ error: status === 500 ? 'internal error' : err.message })
  })

  app.get('/api/health', async () => ({ status: 'ok' }))
  await app.register(authRoutes)
  await app.register(matchRoutes)
  return app
}
