import { matches } from './match.js'
import type { Rng } from './engine.js'

export function startSimulator(matchId: string, intervalMs: number, rng: Rng = Math.random) {
  const timer = setInterval(() => matches.bowl(matchId, rng), intervalMs)
  return () => clearInterval(timer)
}
