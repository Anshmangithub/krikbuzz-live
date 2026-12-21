import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { authenticate } from './auth.js'
import { pool } from './db.js'
import { bus, type LeaderRow } from './events.js'
import { matches } from './match.js'
import { BUCKETS, type Bucket } from './types.js'

interface Target {
  innings: number
  over: number
}

type Position = ReturnType<typeof matches.position>

export function bucketOf(runs: number): Bucket {
  return runs <= 5 ? '0-5' : runs <= 10 ? '6-10' : '11+'
}

export function pointsFor(predicted: Bucket, actual: Bucket): number {
  const gap = Math.abs(BUCKETS.indexOf(predicted) - BUCKETS.indexOf(actual))
  return gap === 0 ? 10 : gap === 1 ? 3 : 0
}

export function firstOpen(p: Position, overs: number): Target {
  if (p.done) return { innings: p.innings + 1, over: 0 }
  if (!p.started) return { innings: p.innings, over: p.over }
  if (p.over + 1 < overs) return { innings: p.innings, over: p.over + 1 }
  return { innings: p.innings + 1, over: 0 }
}

export type Window = 'open' | 'locked' | 'invalid'

export function windowOf(p: Position, overs: number, innings: number, over: number): Window {
  if (over < 0 || over >= overs || innings < 1) return 'invalid'
  const t = firstOpen(p, overs)
  if (innings > t.innings + 1) return 'invalid'
  const before = innings < t.innings || (innings === t.innings && over < t.over)
  return before ? 'locked' : 'open'
}

const body = z.object({
  innings: z.number().int().min(1),
  over: z.number().int().min(0),
  bucket: z.enum(BUCKETS)
})

export async function leaderboard(matchId: string, limit = 50): Promise<LeaderRow[]> {
  const { rows } = await pool.query(
    `select u.id as "userId", u.name,
            coalesce(sum(p.points), 0)::int as points,
            count(*)::int as predictions,
            (count(*) filter (where p.points = 10))::int as correct
       from predictions p join users u on u.id = p.user_id
      where p.match_id = $1
      group by u.id, u.name
      order by points desc, correct desc, min(p.created_at) asc
      limit $2`,
    [matchId, limit]
  )
  return rows.map((r, i) => ({ rank: i + 1, ...r }))
}

export async function scoreOver(matchId: string, innings: number, over: number) {
  const actual = bucketOf(matches.overRuns(matchId, innings, over))
  await pool.query(
    `update predictions
        set points = case abs(array_position($4::text[], bucket) - $5)
                       when 0 then 10 when 1 then 3 else 0 end
      where match_id = $1 and innings = $2 and over = $3 and points is null`,
    [matchId, innings, over, [...BUCKETS], BUCKETS.indexOf(actual) + 1]
  )
  bus.emit('leaderboard', { matchId, leaderboard: await leaderboard(matchId, 20) })
}

export function registerScoring() {
  bus.on('overEnd', e => {
    scoreOver(e.matchId, e.innings, e.over).catch(err => console.error('scoring failed', err))
  })
  bus.on('inningsEnd', e => {
    pool
      .query('update predictions set points = 0 where match_id = $1 and innings = $2 and points is null', [
        e.matchId,
        e.innings
      ])
      .catch(err => console.error('void failed', err))
  })
}

export async function predictionRoutes(app: FastifyInstance) {
  app.post('/api/matches/:id/predictions', { preHandler: authenticate }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const info = matches.info(id)
    const input = body.parse(req.body)
    const check = () => windowOf(matches.position(id), info.overs, input.innings, input.over)

    const state = check()
    if (state === 'invalid') return reply.code(400).send({ error: 'no such over', code: 'invalid_over' })
    if (state === 'locked') return reply.code(409).send({ error: 'prediction window is closed', code: 'locked' })

    const { rows } = await pool.query(
      `insert into predictions (user_id, match_id, innings, over, bucket) values ($1, $2, $3, $4, $5)
       on conflict (user_id, match_id, innings, over) do nothing
       returning id, innings, over, bucket, points, created_at as "createdAt"`,
      [req.user!.id, id, input.innings, input.over, input.bucket]
    )
    if (!rows[0]) {
      return reply.code(409).send({ error: 'already predicted for this over', code: 'duplicate' })
    }
    if (check() === 'locked') {
      await pool.query('delete from predictions where id = $1 and points is null', [rows[0].id])
      return reply.code(409).send({ error: 'prediction window is closed', code: 'locked' })
    }
    return reply.code(201).send({ prediction: rows[0] })
  })

  app.get('/api/matches/:id/predictions/me', { preHandler: authenticate }, async req => {
    const { id } = req.params as { id: string }
    matches.info(id)
    const { rows } = await pool.query(
      `select innings, over, bucket, points from predictions
        where user_id = $1 and match_id = $2 order by innings desc, over desc limit 50`,
      [req.user!.id, id]
    )
    return { predictions: rows }
  })

  app.get('/api/matches/:id/leaderboard', async req => {
    const { id } = req.params as { id: string }
    matches.info(id)
    return { leaderboard: await leaderboard(id) }
  })
}
