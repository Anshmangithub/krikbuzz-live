import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { buildApp } from '../src/app.js'
import { migrate, pool } from '../src/db.js'
import { matches } from '../src/match.js'
import { localCheck } from '../src/moderation.js'
import { SlidingWindow } from '../src/ratelimit.js'
import { resetDb } from './helpers.js'

let app: FastifyInstance
const tokens: string[] = []

beforeAll(async () => {
  await migrate()
  await resetDb()
  await matches.init()
  app = await buildApp()
  for (const n of ['one', 'two', 'three']) {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/signup',
      payload: { email: `${n}@chat.dev`, password: 'password123', name: `Chatter ${n}` }
    })
    tokens.push(res.json().token)
  }
})

afterAll(async () => {
  await app.close()
  await pool.end()
})

const say = (token: string | null, text: unknown) =>
  app.inject({
    method: 'POST',
    url: '/api/matches/demo/chat',
    headers: token ? { authorization: `Bearer ${token}` } : {},
    payload: { text }
  })

describe('moderation rules', () => {
  it('blocks abuse including obfuscation and threats', () => {
    expect(localCheck('you are an idiot').allowed).toBe(false)
    expect(localCheck('f u c k this').allowed).toBe(false)
    expect(localCheck('sh1t umpire').allowed).toBe(false)
    expect(localCheck('fuuuuck').allowed).toBe(false)
    expect(localCheck('kill yourself').allowed).toBe(false)
  })

  it('allows normal banter', () => {
    expect(localCheck('What a six! Brilliant shot').allowed).toBe(true)
    expect(localCheck('Bowling was poor today, come on lads').allowed).toBe(true)
    expect(localCheck('Class act, scunthorpe classic').allowed).toBe(true)
  })
})

describe('sliding window', () => {
  it('allows the limit then blocks until the window passes', () => {
    const w = new SlidingWindow(5, 10000)
    for (let i = 0; i < 5; i++) expect(w.hit('k', 1000 + i).ok).toBe(true)
    const blocked = w.hit('k', 1010)
    expect(blocked.ok).toBe(false)
    expect(blocked.retryAfterMs).toBeGreaterThan(0)
    expect(w.hit('k', 11001).ok).toBe(true)
    expect(w.hit('other', 1010).ok).toBe(true)
  })
})

describe('chat contract', () => {
  it('requires auth', async () => {
    expect((await say(null, 'hello')).statusCode).toBe(401)
  })

  it('rejects empty and oversized text', async () => {
    expect((await say(tokens[2], '   ')).statusCode).toBe(400)
    expect((await say(tokens[2], 'x'.repeat(301))).statusCode).toBe(400)
  })

  it('posts a message and returns it in history', async () => {
    const res = await say(tokens[0], 'Great over!')
    expect(res.statusCode).toBe(201)
    expect(res.json().message).toMatchObject({ text: 'Great over!', name: 'Chatter one' })
    const history = (await app.inject({ url: '/api/matches/demo/chat' })).json().messages
    expect(history.at(-1).text).toBe('Great over!')
  })

  it('stores and returns emoji and Indian scripts intact', async () => {
    const text = 'शानदार छक्का! 🏏🔥 ‑ what a shot'
    const res = await say(tokens[2], text)
    expect(res.statusCode).toBe(201)
    const history = (await app.inject({ url: '/api/matches/demo/chat' })).json().messages
    expect(history.at(-1).text).toBe(text)
  })

  it('blocks abusive messages with 422 and does not store them', async () => {
    const res = await say(tokens[1], 'you are a stupid idiot')
    expect(res.statusCode).toBe(422)
    const { rows } = await pool.query("select count(*)::int as n from chat_messages where text like '%idiot%'")
    expect(rows[0].n).toBe(0)
  })

  it('rate limits at 5 messages per 10 seconds per user', async () => {
    const codes: number[] = []
    for (let i = 0; i < 7; i++) codes.push((await say(tokens[1], `msg ${i}`)).statusCode)
    expect(codes.slice(0, 4)).toEqual([201, 201, 201, 201])
    expect(codes.slice(4).every(c => c === 429)).toBe(true)
    const blocked = await say(tokens[1], 'again')
    expect(blocked.headers['retry-after']).toBeTruthy()
    expect((await say(tokens[2], 'someone else is fine')).statusCode).toBe(201)
  })
})
