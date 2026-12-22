import { describe, expect, it } from 'vitest'
import { chip, describe as describeBall, formatOvers, nextOver, runRate, shortName } from '../src/lib/format'
import type { Ball } from '../src/types'

const ball = (p: Partial<Ball> = {}): Ball => ({
  matchId: 'demo',
  seq: 1,
  innings: 1,
  over: 0,
  ball: 1,
  legal: true,
  batter: 'A',
  bowler: 'B',
  runs: 0,
  extras: 0,
  extraType: null,
  wicket: false,
  wicketKind: null,
  outPlayer: null,
  commentary: null,
  score: { runs: 0, wickets: 0, legalBalls: 1, target: null },
  createdAt: new Date().toISOString(),
  ...p
})

describe('formatting', () => {
  it('formats overs and run rate', () => {
    expect(formatOvers(0)).toBe('0.0')
    expect(formatOvers(32)).toBe('5.2')
    expect(runRate(30, 30)).toBe('6.00')
    expect(runRate(5, 0)).toBe('0.00')
  })

  it('shortens team names', () => {
    expect(shortName('Thunder Kings')).toBe('TK')
  })

  it('labels deliveries', () => {
    expect(chip(ball({ runs: 4 })).label).toBe('4')
    expect(chip(ball({ runs: 6 })).label).toBe('6')
    expect(chip(ball({ wicket: true })).label).toBe('W')
    expect(chip(ball({ runs: 0 })).label).toBe('•')
    expect(chip(ball({ legal: false, extras: 1, extraType: 'wide' })).label).toBe('Wd')
    expect(chip(ball({ legal: false, extras: 1, runs: 4, extraType: 'noball' })).label).toBe('5Nb')
    expect(describeBall(ball({ wicket: true, outPlayer: 'A', wicketKind: 'bowled' }))).toBe('OUT, A bowled')
  })

  it('finds the next over to predict', () => {
    expect(nextOver(ball({ over: 0, ball: 3 }), 5)).toEqual({ innings: 1, over: 1 })
    expect(nextOver(ball({ over: 1, ball: 6 }), 5)).toEqual({ innings: 1, over: 2 })
    expect(nextOver(ball({ over: 4, ball: 2 }), 5)).toEqual({ innings: 2, over: 0 })
    expect(nextOver(ball({ over: 4, ball: 6, score: { runs: 40, wickets: 2, legalBalls: 30, target: null } }), 5)).toEqual({ innings: 2, over: 0 })
    expect(nextOver(ball({ over: 1, score: { runs: 20, wickets: 10, legalBalls: 8, target: null } }), 5)).toEqual({ innings: 2, over: 0 })
    expect(nextOver(ball({ innings: 2, over: 1, score: { runs: 50, wickets: 1, legalBalls: 9, target: 50 } }), 5)).toEqual({ innings: 3, over: 0 })
  })
})
