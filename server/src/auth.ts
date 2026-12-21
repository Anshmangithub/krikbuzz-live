import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import jwt from 'jsonwebtoken'
import { z } from 'zod'
import { config } from './config.js'
import { pool } from './db.js'
import { hashPassword, verifyPassword } from './password.js'

export type Role = 'fan' | 'admin'
export interface AuthUser {
  id: string
  email: string
  name: string
  role: Role
}

declare module 'fastify' {
  interface FastifyRequest {
    user?: AuthUser
  }
}

const signupBody = z.object({
  email: z.string().trim().toLowerCase().email().max(200),
  password: z.string().min(8).max(200),
  name: z.string().trim().min(1).max(50)
})

const loginBody = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1).max(200)
})

export function signToken(user: AuthUser) {
  return jwt.sign({ sub: user.id, role: user.role }, config.jwtSecret, { expiresIn: '7d' })
}

export async function userFromToken(token: string): Promise<AuthUser | null> {
  try {
    const payload = jwt.verify(token, config.jwtSecret) as { sub: string }
    const { rows } = await pool.query(
      'select id, email, name, role from users where id = $1',
      [payload.sub]
    )
    return rows[0] ?? null
  } catch {
    return null
  }
}

export async function authenticate(req: FastifyRequest, reply: FastifyReply) {
  const header = req.headers.authorization
  const token = header?.startsWith('Bearer ') ? header.slice(7) : null
  const user = token ? await userFromToken(token) : null
  if (!user) return reply.code(401).send({ error: 'unauthorized' })
  req.user = user
}

export function requireRole(role: Role) {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    await authenticate(req, reply)
    if (reply.sent) return
    if (req.user!.role !== role) return reply.code(403).send({ error: 'forbidden' })
  }
}

export async function seedAdmin() {
  const hash = await hashPassword(config.adminPassword)
  await pool.query(
    `insert into users (email, name, password_hash, role) values ($1, 'Admin', $2, 'admin')
     on conflict (email) do update set role = 'admin', password_hash = excluded.password_hash`,
    [config.adminEmail, hash]
  )
}

export async function authRoutes(app: FastifyInstance) {
  app.post('/api/auth/signup', async (req, reply) => {
    const body = signupBody.parse(req.body)
    const hash = await hashPassword(body.password)
    try {
      const { rows } = await pool.query(
        `insert into users (email, name, password_hash) values ($1, $2, $3)
         returning id, email, name, role`,
        [body.email, body.name, hash]
      )
      const user: AuthUser = rows[0]
      return reply.code(201).send({ token: signToken(user), user })
    } catch (e: any) {
      if (e.code === '23505') return reply.code(409).send({ error: 'email already registered' })
      throw e
    }
  })

  app.post('/api/auth/login', async (req, reply) => {
    const body = loginBody.parse(req.body)
    const { rows } = await pool.query('select * from users where email = $1', [body.email])
    const row = rows[0]
    const ok = row ? await verifyPassword(body.password, row.password_hash) : false
    if (!ok) return reply.code(401).send({ error: 'invalid credentials' })
    const user: AuthUser = { id: row.id, email: row.email, name: row.name, role: row.role }
    return { token: signToken(user), user }
  })

  app.get('/api/auth/me', { preHandler: authenticate }, async (req) => ({ user: req.user }))
}
