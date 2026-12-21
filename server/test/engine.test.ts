import { describe, expect, it } from 'vitest'
import { advance, deliver, restore, startInnings } from '../src/engine.js'
import { KINGS, STRIKERS } from '../src/teams.js'
import { ball } from './helpers.js'

function lcg(seed: number) {
  let s = seed
  return () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296
}

describe('engine', () => {
  it('rotates strike on odd runs and at over end', () => {
    let s = startInnings(1, null)
    s = advance(s, ball({ runs: 1 }), 5)
    expect([s.striker, s.nonStriker]).toEqual([1, 0])
    s = advance(s, ball({ runs: 2 }), 5)
    expect([s.striker, s.nonStriker]).toEqual([1, 0])
    for (let i = 0; i < 4; i++) s = advance(s, ball({ runs: 0 }), 5)
    expect(s.over).toBe(1)
    expect(s.legalInOver).toBe(0)
    expect([s.striker, s.nonStriker]).toEqual([0, 1])
  })

  it('does not advance the over on illegal deliveries', () => {
    let s = startInnings(1, null)
    s = advance(s, ball({ legal: false, extras: 1, extraType: 'wide' }), 5)
    expect(s.legalInOver).toBe(0)
    expect(s.runs).toBe(1)
  })

  it('brings in the next batter on a wicket', () => {
    let s = startInnings(1, null)
    s = advance(s, ball({ wicket: true }), 5)
    expect(s.striker).toBe(2)
    expect(s.nextBatter).toBe(3)
    expect(s.wickets).toBe(1)
  })

  it('ends the innings on overs, all out and target', () => {
    let s = startInnings(1, null)
    for (let i = 0; i < 30; i++) s = advance(s, ball(), 5)
    expect(s.done).toBe(true)

    let w = startInnings(1, null)
    for (let i = 0; i < 10; i++) w = advance(w, ball({ wicket: true }), 5)
    expect(w.done).toBe(true)

    const t = advance(startInnings(2, 5), ball({ runs: 6 }), 5)
    expect(t.done).toBe(true)
  })

  it('produces a legal-ball count that matches overs for generated innings', () => {
    const rng = lcg(7)
    let s = startInnings(1, null)
    let guard = 0
    while (!s.done && guard++ < 1000) s = advance(s, deliver(s, STRIKERS, KINGS, rng), 5)
    expect(s.done).toBe(true)
    expect(s.legalBalls <= 30).toBe(true)
  })

  it('restores the same state from stored balls', () => {
    const rng = lcg(42)
    let s = startInnings(1, null)
    const balls = []
    for (let i = 0; i < 17; i++) {
      const d = deliver(s, STRIKERS, KINGS, rng)
      balls.push(ball({ ...d, seq: i + 1 }))
      s = advance(s, d, 5)
    }
    expect(restore(balls, 5, null)).toEqual(s)
  })
})
