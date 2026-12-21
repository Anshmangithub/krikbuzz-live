import { pool } from '../src/db.js'
import type { Ball } from '../src/types.js'

export async function resetDb() {
  await pool.query('truncate predictions, chat_messages, balls, users restart identity cascade')
}

export function ball(partial: Partial<Ball> = {}): Ball {
  return {
    matchId: 'm',
    seq: 1,
    innings: 1,
    over: 0,
    ball: 1,
    legal: true,
    batter: 'A',
    bowler: 'X',
    runs: 0,
    extras: 0,
    extraType: null,
    wicket: false,
    wicketKind: null,
    outPlayer: null,
    commentary: null,
    score: { runs: 0, wickets: 0, legalBalls: 0, target: null },
    createdAt: new Date().toISOString(),
    ...partial
  }
}
