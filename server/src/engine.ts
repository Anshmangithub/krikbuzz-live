import type { Ball, Delivery, ExtraType, Team } from './types.js'

export interface InningsState {
  innings: number
  over: number
  legalInOver: number
  legalBalls: number
  runs: number
  wickets: number
  striker: number
  nonStriker: number
  nextBatter: number
  target: number | null
  done: boolean
}

export type Rng = () => number

interface Outcome {
  weight: number
  runs?: number
  wicket?: boolean
  extra?: ExtraType
}

const OUTCOMES: Outcome[] = [
  { weight: 30, runs: 0 },
  { weight: 29, runs: 1 },
  { weight: 8, runs: 2 },
  { weight: 1, runs: 3 },
  { weight: 11, runs: 4 },
  { weight: 6, runs: 6 },
  { weight: 5, wicket: true },
  { weight: 4, extra: 'wide' },
  { weight: 2, extra: 'noball' },
  { weight: 2, extra: 'legbye' },
  { weight: 1, extra: 'bye' }
]

const TOTAL_WEIGHT = OUTCOMES.reduce((sum, o) => sum + o.weight, 0)
const WICKET_KINDS = ['bowled', 'caught', 'lbw', 'caught', 'run out', 'stumped']
const BOWLER_POOL = [6, 7, 8, 9, 10]

export function startInnings(innings: number, target: number | null): InningsState {
  return {
    innings,
    over: 0,
    legalInOver: 0,
    legalBalls: 0,
    runs: 0,
    wickets: 0,
    striker: 0,
    nonStriker: 1,
    nextBatter: 2,
    target,
    done: false
  }
}

function pick(rng: Rng): Outcome {
  let roll = rng() * TOTAL_WEIGHT
  for (const o of OUTCOMES) {
    roll -= o.weight
    if (roll < 0) return o
  }
  return OUTCOMES[0]
}

export function deliver(state: InningsState, batting: Team, bowling: Team, rng: Rng): Delivery {
  const o = pick(rng)
  const batter = batting.players[state.striker]
  const bowler = bowling.players[BOWLER_POOL[state.over % BOWLER_POOL.length]]
  const extra = o.extra ?? null
  const legal = extra !== 'wide' && extra !== 'noball'
  let runs = o.runs ?? 0
  let extras = 0
  if (extra === 'wide') extras = rng() < 0.15 ? 5 : 1
  else if (extra === 'noball') {
    extras = 1
    runs = [0, 1, 4, 6][Math.floor(rng() * 4)]
  } else if (extra) extras = rng() < 0.2 ? 2 : 1

  return {
    innings: state.innings,
    over: state.over,
    ball: state.legalInOver + (legal ? 1 : 0),
    legal,
    batter,
    bowler,
    runs,
    extras,
    extraType: extra,
    wicket: !!o.wicket,
    wicketKind: o.wicket ? WICKET_KINDS[Math.floor(rng() * WICKET_KINDS.length)] : null,
    outPlayer: o.wicket ? batter : null
  }
}

export function advance(state: InningsState, ball: Delivery, overs: number): InningsState {
  const next = { ...state }
  next.runs += ball.runs + ball.extras
  next.wickets += ball.wicket ? 1 : 0
  if (ball.legal) {
    next.legalBalls += 1
    next.legalInOver += 1
  }

  const physical = ball.runs + (ball.extraType === 'bye' || ball.extraType === 'legbye' ? ball.extras : 0)
  if (ball.wicket) {
    next.striker = next.nextBatter
    next.nextBatter += 1
  } else if (physical % 2 === 1) {
    next.striker = state.nonStriker
    next.nonStriker = state.striker
  }

  if (next.legalInOver === 6) {
    next.over += 1
    next.legalInOver = 0
    ;[next.striker, next.nonStriker] = [next.nonStriker, next.striker]
  }

  next.done =
    next.legalBalls >= overs * 6 ||
    next.wickets >= 10 ||
    (next.target !== null && next.runs >= next.target)
  return next
}

export function restore(balls: Ball[], overs: number, previousRuns: number | null): InningsState {
  const innings = balls[0].innings
  const target = innings % 2 === 0 && previousRuns !== null ? previousRuns + 1 : null
  return balls.reduce((s, b) => advance(s, b, overs), startInnings(innings, target))
}
