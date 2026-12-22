import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { FastifyInstance } from 'fastify'

const send = vi.fn()
vi.mock('web-push', () => ({
  generateVAPIDKeys: () => ({ publicKey: 'test-public', privateKey: 'test-private' }),
  setVapidDetails: vi.fn(),
  sendNotification: (...args: unknown[]) => send(...args)
}))

import { buildApp } from '../src/app.js'
import { migrate, pool } from '../src/db.js'
import { matches } from '../src/match.js'
import { initPush, registerWicketPush } from '../src/push.js'
import { resetDb } from './helpers.js'

let app: FastifyInstance

const sub = (id: string) => ({
  subscription: { endpoint: `https://push.example.com/${id}`, keys: { p256dh: 'p'.repeat(20), auth: 'a'.repeat(10) } }
})

beforeAll(async () => {
  await migrate()
  await resetDb()
  await pool.query('truncate push_subscriptions, kv')
  await matches.init()
  await initPush()
  registerWicketPush()
  app = await buildApp()
})

afterAll(async () => {
  await app.close()
  await matches.flush('demo')
  await pool.end()
})

function bowlUntilWicket() {
  for (let i = 0; i < 2000; i++) {
    const b = matches.bowl('demo')
    if (b.wicket) return b
  }
  throw new Error('no wicket produced')
}

describe('wicket push notifications', () => {
  it('serves the VAPID public key and stores subscriptions', async () => {
    expect((await app.inject({ url: '/api/push/key' })).json().publicKey).toBe('test-public')
    expect((await app.inject({ method: 'POST', url: '/api/push/subscribe', payload: sub('a') })).statusCode).toBe(201)
    expect((await app.inject({ method: 'POST', url: '/api/push/subscribe', payload: { subscription: { endpoint: 'bad' } } })).statusCode).toBe(400)
  })

  it('notifies every subscriber on a wicket and only on a wicket', async () => {
    await app.inject({ method: 'POST', url: '/api/push/subscribe', payload: sub('b') })
    send.mockClear()
    send.mockResolvedValue({})
    let b = matches.bowl('demo')
    while (b.wicket) b = matches.bowl('demo')
    await new Promise(r => setTimeout(r, 50))
    expect(send).not.toHaveBeenCalled()

    const w = bowlUntilWicket()
    await new Promise(r => setTimeout(r, 100))
    expect(send).toHaveBeenCalledTimes(2)
    const payload = JSON.parse(send.mock.calls[0][1])
    expect(payload.title).toContain('WICKET')
    expect(payload.title).toContain(w.outPlayer)
  })

  it('removes subscriptions the push service reports as gone', async () => {
    await pool.query('truncate push_subscriptions')
    await app.inject({ method: 'POST', url: '/api/push/subscribe', payload: sub('gone') })
    send.mockReset()
    send.mockRejectedValue({ statusCode: 410 })
    bowlUntilWicket()
    await new Promise(r => setTimeout(r, 150))
    const { rows } = await pool.query('select count(*)::int as n from push_subscriptions')
    expect(rows[0].n).toBe(0)
  })
})
