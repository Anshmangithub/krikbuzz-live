import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { buildApp } from '../src/app.js'
import { migrate, pool } from '../src/db.js'
import { seedAdmin } from '../src/auth.js'

let app: FastifyInstance
const email = `fan${Date.now()}@test.dev`

beforeAll(async () => {
  await migrate()
  await seedAdmin()
  app = await buildApp()
})

afterAll(async () => {
  await app.close()
  await pool.end()
})

describe('health', () => {
  it('returns ok', async () => {
    const res = await app.inject({ url: '/api/health' })
    expect(res.statusCode).toBe(200)
    expect(res.json()).toEqual({ status: 'ok' })
  })
})

describe('auth', () => {
  it('signs up as fan and returns token and user', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/signup',
      payload: { email, password: 'password123', name: 'Test Fan' }
    })
    expect(res.statusCode).toBe(201)
    const body = res.json()
    expect(body.token).toBeTruthy()
    expect(body.user).toMatchObject({ email, name: 'Test Fan', role: 'fan' })
    expect(body.user.password_hash).toBeUndefined()
  })

  it('rejects duplicate email', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/signup',
      payload: { email, password: 'password123', name: 'Again' }
    })
    expect(res.statusCode).toBe(409)
  })

  it('rejects invalid signup input', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/signup',
      payload: { email: 'nope', password: 'short', name: '' }
    })
    expect(res.statusCode).toBe(400)
  })

  it('cannot self-assign admin role', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/signup',
      payload: { email: `x${email}`, password: 'password123', name: 'Sneaky', role: 'admin' }
    })
    expect(res.json().user.role).toBe('fan')
  })

  it('logs in with correct password and rejects wrong one', async () => {
    const ok = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email, password: 'password123' }
    })
    expect(ok.statusCode).toBe(200)
    expect(ok.json().token).toBeTruthy()

    const bad = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email, password: 'wrongpassword' }
    })
    expect(bad.statusCode).toBe(401)
  })

  it('requires bearer token on /me and honours it', async () => {
    const anon = await app.inject({ url: '/api/auth/me' })
    expect(anon.statusCode).toBe(401)

    const login = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email, password: 'password123' }
    })
    const me = await app.inject({
      url: '/api/auth/me',
      headers: { authorization: `Bearer ${login.json().token}` }
    })
    expect(me.statusCode).toBe(200)
    expect(me.json().user.email).toBe(email)
  })

  it('rejects a forged token', async () => {
    const res = await app.inject({
      url: '/api/auth/me',
      headers: { authorization: 'Bearer abc.def.ghi' }
    })
    expect(res.statusCode).toBe(401)
  })

  it('seeds an admin who can log in with role admin', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'admin@test.dev', password: 'adminpass123' }
    })
    expect(res.json().user.role).toBe('admin')
  })
})
