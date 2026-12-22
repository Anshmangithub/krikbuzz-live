import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { migrate, pool } from '../src/db.js'
import { bus, type PlannedBall } from '../src/events.js'
import { matches } from '../src/match.js'
import { parseBatch, registerCommentary } from '../src/commentary.js'
import { ball, resetDb } from './helpers.js'

beforeAll(async () => {
  await migrate()
  await resetDb()
  await matches.init()
})

afterAll(async () => {
  await matches.flush('demo')
  await pool.end()
})

describe('innings plan', () => {
  it('bowls exactly the planned deliveries, then plans the next innings', () => {
    const plans: { innings: number; steps: PlannedBall[] }[] = []
    bus.on('plan', e => plans.push(e))
    const bowled = []
    for (let i = 0; i < 400 && plans.length < 2; i++) bowled.push(matches.bowl('demo'))
    const first = plans[0]
    expect(first.innings).toBe(1)
    const inn1 = bowled.filter(b => b.innings === 1)
    expect(inn1).toHaveLength(first.steps.length)
    first.steps.forEach((s, i) => {
      expect(s.ordinal).toBe(i)
      expect(inn1[i]).toMatchObject({ ...s.d, score: s.score })
    })
    expect(plans[1].innings).toBe(2)
    expect(plans[1].steps[0].score.target).not.toBeNull()
  })

  it('maps a ball to its ordinal within the innings', () => {
    const b = matches.bowl('demo')
    expect(matches.ballAt('demo', b.innings, matches.ordinalOf(b))?.seq).toBe(b.seq)
  })
})

describe('batch commentary parsing', () => {
  const steps: PlannedBall[] = [
    { ordinal: 0, d: { ...ball({ batter: 'A. Verma', bowler: 'F. Morgan', runs: 4 }) }, score: { runs: 4, wickets: 0, legalBalls: 1, target: null } },
    { ordinal: 1, d: { ...ball({ batter: 'A. Verma', bowler: 'F. Morgan', runs: 0 }) }, score: { runs: 4, wickets: 0, legalBalls: 2, target: null } }
  ]

  it('keeps grounded lines and drops invented ones', () => {
    const raw = JSON.stringify({
      lines: [
        { i: 0, text: 'FOUR! A. Verma drives it through cover.' },
        { i: 1, text: 'A. Verma makes 87 now, a record for F. Morgan.' }
      ]
    })
    const out = parseBatch(raw, steps, 'demo')
    expect(out.get(0)).toContain('FOUR')
    expect(out.has(1)).toBe(false)
  })

  it('ignores malformed model output', () => {
    expect(parseBatch('not json', steps, 'demo').size).toBe(0)
    expect(parseBatch(null, steps, 'demo').size).toBe(0)
    expect(parseBatch('{"lines":[{"i":9,"text":"x"}]}', steps, 'demo').size).toBe(0)
  })

  it('always sets a commentary line on every bowled ball', async () => {
    registerCommentary()
    const b = matches.bowl('demo')
    await new Promise(r => setTimeout(r, 30))
    const stored = (await matches.ballsSince('demo', b.seq - 1))[0]
    expect(stored.commentary).toBeTruthy()
  })
})
