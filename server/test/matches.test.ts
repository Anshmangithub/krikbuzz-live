import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { buildApp } from '../src/app.js'
import { migrate, pool } from '../src/db.js'
import { seedAdmin } from '../src/auth.js'
import { matches } from '../src/match.js'
import { resetDb } from './helpers.js'

let app: FastifyInstance
let adminToken = ''
let fanToken = ''

async function token(email: string, password: string) {
  const res = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email, password } })
  return res.json().token as string
}

beforeAll(async () => {
  await migrate()
  await resetDb()
  await seedAdmin()
  await matches.init()
  app = await buildApp()
  adminToken = await token('admin@test.dev', 'adminpass123')
  const signup = await app.inject({
    method: 'POST',
    url: '/api/auth/signup',
    payload: { email: 'fan@test.dev', password: 'password123', name: 'Fan' }
  })
  fanToken = signup.json().token
})

afterAll(async () => {
  await app.close()
  await matches.flush('demo')
  await pool.end()
})

const simulate = (tok: string | null, count = 1) =>
  app.inject({
    method: 'POST',
    url: '/api/matches/demo/simulate',
    headers: tok ? { authorization: `Bearer ${tok}` } : {},
    payload: { count }
  })

describe('matches contract', () => {
  it('lists the demo match', async () => {
    const res = await app.inject({ url: '/api/matches' })
    expect(res.statusCode).toBe(200)
    expect(res.json().matches.map((m: any) => m.id)).toContain('demo')
  })

  it('protects simulate by role', async () => {
    expect((await simulate(null)).statusCode).toBe(401)
    expect((await simulate(fanToken)).statusCode).toBe(403)
    const ok = await simulate(adminToken, 14)
    expect(ok.statusCode).toBe(200)
    expect(ok.json().generated).toBe(14)
  })

  it('returns an unknown match as 404', async () => {
    expect((await app.inject({ url: '/api/matches/nope' })).statusCode).toBe(404)
    expect((await app.inject({ url: '/api/matches/nope/balls?since=0' })).statusCode).toBe(404)
  })

  it('returns every ball after seq in order with no gaps', async () => {
    const all = (await app.inject({ url: '/api/matches/demo/balls?since=0' })).json().balls
    expect(all.length).toBe(14)
    all.forEach((b: any, i: number) => expect(b.seq).toBe(i + 1))

    const tail = (await app.inject({ url: '/api/matches/demo/balls?since=10' })).json().balls
    expect(tail.map((b: any) => b.seq)).toEqual([11, 12, 13, 14])

    const none = (await app.inject({ url: '/api/matches/demo/balls?since=14' })).json().balls
    expect(none).toEqual([])
  })

  it('rejects an invalid since', async () => {
    expect((await app.inject({ url: '/api/matches/demo/balls?since=-3' })).statusCode).toBe(400)
  })

  it('persists balls and serves the same data from the database', async () => {
    await matches.flush('demo')
    const { rows } = await pool.query('select count(*)::int as n, max(seq) as max from balls where match_id = $1', ['demo'])
    expect(rows[0]).toEqual({ n: 14, max: 14 })
  })

  it('keeps the scorecard consistent with the stored balls', async () => {
    const snap = (await app.inject({ url: '/api/matches/demo' })).json()
    const balls = (await app.inject({ url: '/api/matches/demo/balls?since=0' })).json().balls
    const first = snap.scorecard[0]
    const mine = balls.filter((b: any) => b.innings === first.innings)
    expect(first.runs).toBe(mine.reduce((s: number, b: any) => s + b.runs + b.extras, 0))
    expect(first.wickets).toBe(mine.filter((b: any) => b.wicket).length)
    expect(first.legalBalls).toBe(mine.filter((b: any) => b.legal).length)
    expect(snap.lastSeq).toBe(14)
  })

  it('rebuilds state after a restart and keeps sequencing', async () => {
    await matches.flush('demo')
    await matches.init()
    await simulate(adminToken, 3)
    const all = (await app.inject({ url: '/api/matches/demo/balls?since=0' })).json().balls
    expect(all.map((b: any) => b.seq)).toEqual(Array.from({ length: 17 }, (_, i) => i + 1))
  })

  it('plays full innings and rolls into the next one', async () => {
    await simulate(adminToken, 120)
    const snap = (await app.inject({ url: '/api/matches/demo' })).json()
    expect(snap.scorecard.length).toBeGreaterThan(0)
    const innings = new Set(
      (await app.inject({ url: '/api/matches/demo/balls?since=0' })).json().balls.map((b: any) => b.innings)
    )
    expect(innings.size).toBeGreaterThan(1)
  })
})
