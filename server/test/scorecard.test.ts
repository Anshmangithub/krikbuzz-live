import { describe, expect, it } from 'vitest'
import { buildInnings, formatOvers } from '../src/scorecard.js'
import { ball } from './helpers.js'

const card = (balls: ReturnType<typeof ball>[], target: number | null = null) =>
  buildInnings(balls, 1, 'Team', 5, target)

describe('scorecard', () => {
  it('formats overs from legal balls', () => {
    expect(formatOvers(0)).toBe('0.0')
    expect(formatOvers(5)).toBe('0.5')
    expect(formatOvers(6)).toBe('1.0')
    expect(formatOvers(32)).toBe('5.2')
  })

  it('counts runs, wickets and legal balls only', () => {
    const c = card([
      ball({ runs: 4 }),
      ball({ legal: false, extras: 1, extraType: 'wide' }),
      ball({ legal: false, extras: 1, runs: 6, extraType: 'noball' }),
      ball({ wicket: true, wicketKind: 'bowled', outPlayer: 'A' }),
      ball({ extras: 2, extraType: 'legbye' })
    ])
    expect(c.runs).toBe(4 + 1 + 7 + 2)
    expect(c.wickets).toBe(1)
    expect(c.legalBalls).toBe(3)
    expect(c.overs).toBe('0.3')
    expect(c.extras).toBe(4)
  })

  it('computes run rate from legal balls', () => {
    const balls = Array.from({ length: 12 }, () => ball({ runs: 1 }))
    expect(card(balls).runRate).toBe(6)
    expect(card([ball({ legal: false, extras: 1, extraType: 'wide' })]).runRate).toBe(0)
    expect(card([ball({ runs: 4 }), ball({ runs: 2 }), ball({ runs: 1 })]).runRate).toBe(14)
  })

  it('does not count wides as balls faced and credits batter runs', () => {
    const c = card([
      ball({ runs: 4 }),
      ball({ legal: false, extras: 1, extraType: 'wide' }),
      ball({ runs: 6 })
    ])
    const a = c.batters[0]
    expect(a.runs).toBe(10)
    expect(a.balls).toBe(2)
    expect(a.fours).toBe(1)
    expect(a.sixes).toBe(1)
  })

  it('charges byes and leg byes to extras, not the bowler', () => {
    const c = card([
      ball({ extras: 3, extraType: 'bye' }),
      ball({ legal: false, extras: 1, extraType: 'wide' }),
      ball({ runs: 2 })
    ])
    expect(c.bowlers[0].runs).toBe(3)
    expect(c.bowlers[0].balls).toBe(2)
    expect(c.bowlers[0].economy).toBe(9)
  })

  it('does not credit run outs to the bowler and marks dismissal', () => {
    const c = card([
      ball({ wicket: true, wicketKind: 'run out', outPlayer: 'A' }),
      ball({ batter: 'B', wicket: true, wicketKind: 'bowled', outPlayer: 'B' })
    ])
    expect(c.bowlers[0].wickets).toBe(1)
    expect(c.batters[0].out).toBe(true)
    expect(c.batters[1].dismissal).toBe('bowled b X')
  })

  it('marks completion on overs, wickets and target', () => {
    expect(card(Array.from({ length: 30 }, () => ball())).complete).toBe(true)
    expect(card(Array.from({ length: 29 }, () => ball())).complete).toBe(false)
    expect(card(Array.from({ length: 10 }, () => ball({ wicket: true }))).complete).toBe(true)
    expect(card([ball({ runs: 6 })], 6).complete).toBe(true)
  })
})
