import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { buildApp } from '../src/app.js'
import { migrate, pool } from '../src/db.js'
import { seedAdmin } from '../src/auth.js'
import { matches } from '../src/match.js'
import { bucketOf, pointsFor, registerScoring, windowOf } from '../src/predictions.js'
import { resetDb } from './helpers.js'

let app: FastifyInstance
const tokens: string[] = []

const pos = (o: Partial<ReturnType<typeof matches.position>> = {}) => ({
  innings: 1,
  over: 0,
  legalInOver: 0,
  started: false,
  done: false,
  ...o
})

describe('prediction rules', () => {
  it('buckets runs', () => {
    expect([0, 5, 6, 10, 11, 30].map(bucketOf)).toEqual(['0-5', '0-5', '6-10', '6-10', '11+', '11+'])
  })

  it('awards 10 for exact, 3 for adjacent, 0 otherwise', () => {
    expect(pointsFor('6-10', '6-10')).toBe(10)
    expect(pointsFor('0-5', '6-10')).toBe(3)
    expect(pointsFor('11+', '6-10')).toBe(3)
    expect(pointsFor('0-5', '11+')).toBe(0)
    expect(pointsFor('11+', '0-5')).toBe(0)
  })

  it('opens the upcoming over and locks it when the over starts', () => {
    expect(windowOf(pos(), 5, 1, 0)).toBe('open')
    expect(windowOf(pos({ started: true }), 5, 1, 0)).toBe('locked')
    expect(windowOf(pos({ started: true }), 5, 1, 1)).toBe('open')
    expect(windowOf(pos({ over: 2, started: true }), 5, 1, 1)).toBe('locked')
  })

  it('rolls to the next innings and rejects impossible overs', () => {
    expect(windowOf(pos({ over: 4, started: true }), 5, 2, 0)).toBe('open')
    expect(windowOf(pos({ done: true }), 5, 1, 3)).toBe('locked')
    expect(windowOf(pos({ done: true }), 5, 2, 0)).toBe('open')
    expect(windowOf(pos(), 5, 1, 5)).toBe('invalid')
    expect(windowOf(pos(), 5, 9, 0)).toBe('invalid')
    expect(windowOf(pos(), 5, 0, 0)).toBe('invalid')
  })
})

beforeAll(async () => {
  await migrate()
  await resetDb()
  await seedAdmin()
  await matches.init()
  registerScoring()
  app = await buildApp()
  for (const n of ['a', 'b', 'c']) {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/signup',
      payload: { email: `${n}@pred.dev`, password: 'password123', name: `Fan ${n}` }
    })
    tokens.push(res.json().token)
  }
})

afterAll(async () => {
  await app.close()
  await matches.flush('demo')
  await pool.end()
})

const predict = (token: string | null, payload: object) =>
  app.inject({
    method: 'POST',
    url: '/api/matches/demo/predictions',
    headers: token ? { authorization: `Bearer ${token}` } : {},
    payload
  })

describe('predictions contract', () => {
  it('requires auth', async () => {
    expect((await predict(null, { innings: 1, over: 0, bucket: '0-5' })).statusCode).toBe(401)
  })

  it('rejects bad input', async () => {
    expect((await predict(tokens[0], { innings: 1, over: 0, bucket: '12-20' })).statusCode).toBe(400)
    expect((await predict(tokens[0], { innings: 1, over: 99, bucket: '0-5' })).statusCode).toBe(400)
  })

  it('accepts one prediction per fan per over', async () => {
    const first = await predict(tokens[0], { innings: 1, over: 0, bucket: '6-10' })
    expect(first.statusCode).toBe(201)
    const again = await predict(tokens[0], { innings: 1, over: 0, bucket: '0-5' })
    expect(again.statusCode).toBe(409)
    expect(again.json().code).toBe('duplicate')
  })

  it('survives concurrent duplicate submissions', async () => {
    const results = await Promise.all(
      Array.from({ length: 8 }, () => predict(tokens[1], { innings: 1, over: 0, bucket: '0-5' }))
    )
    expect(results.filter(r => r.statusCode === 201)).toHaveLength(1)
    expect(results.filter(r => r.statusCode === 409)).toHaveLength(7)
  })

  it('locks the over once its first ball is bowled', async () => {
    matches.bowl('demo')
    const late = await predict(tokens[2], { innings: 1, over: 0, bucket: '0-5' })
    expect(late.statusCode).toBe(409)
    expect(late.json().code).toBe('locked')
    expect((await predict(tokens[2], { innings: 1, over: 1, bucket: '11+' })).statusCode).toBe(201)
  })

  it('scores the over after it ends and ranks the leaderboard', async () => {
    await predict(tokens[0], { innings: 1, over: 1, bucket: '6-10' })
    while (matches.position('demo').over < 1) matches.bowl('demo')
    const runs = matches.overRuns('demo', 1, 0)

    let rows: any[] = []
    for (let i = 0; i < 40 && !rows.length; i++) {
      await new Promise(r => setTimeout(r, 25))
      rows = (await pool.query('select bucket, points from predictions where over = 0 and points is not null')).rows
    }
    expect(rows).toHaveLength(2)
    for (const r of rows) expect(r.points).toBe(pointsFor(r.bucket, bucketOf(runs)))

    const board = (await app.inject({ url: '/api/matches/demo/leaderboard' })).json().leaderboard
    expect(board.length).toBeGreaterThan(0)
    expect(board[0].rank).toBe(1)
    const pts = board.map((r: any) => r.points)
    expect([...pts].sort((a, b) => b - a)).toEqual(pts)
  })

  it('does not double score on repeated over end', async () => {
    const before = (await pool.query('select sum(points)::int as s from predictions')).rows[0].s
    const { scoreOver } = await import('../src/predictions.js')
    await scoreOver('demo', 1, 0)
    const after = (await pool.query('select sum(points)::int as s from predictions')).rows[0].s
    expect(after).toBe(before)
  })

  it('lists my predictions', async () => {
    const res = await app.inject({
      url: '/api/matches/demo/predictions/me',
      headers: { authorization: `Bearer ${tokens[0]}` }
    })
    expect(res.json().predictions.length).toBeGreaterThanOrEqual(1)
  })
})
