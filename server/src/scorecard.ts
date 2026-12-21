import type { Ball } from './types.js'

export interface BatterLine {
  name: string
  runs: number
  balls: number
  fours: number
  sixes: number
  out: boolean
  dismissal: string | null
}

export interface BowlerLine {
  name: string
  balls: number
  overs: string
  runs: number
  wickets: number
  economy: number
}

export interface InningsCard {
  innings: number
  battingTeam: string
  runs: number
  wickets: number
  legalBalls: number
  overs: string
  runRate: number
  extras: number
  target: number | null
  complete: boolean
  batters: BatterLine[]
  bowlers: BowlerLine[]
}

export function formatOvers(legalBalls: number) {
  return `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`
}

const round2 = (n: number) => Math.round(n * 100) / 100

export function buildInnings(
  balls: Ball[],
  innings: number,
  battingTeam: string,
  maxOvers: number,
  target: number | null
): InningsCard {
  const batters = new Map<string, BatterLine>()
  const bowlers = new Map<string, BowlerLine>()
  let runs = 0
  let wickets = 0
  let legalBalls = 0
  let extras = 0

  for (const b of balls) {
    runs += b.runs + b.extras
    extras += b.extras
    if (b.legal) legalBalls += 1
    if (b.wicket) wickets += 1

    let bat = batters.get(b.batter)
    if (!bat) {
      bat = { name: b.batter, runs: 0, balls: 0, fours: 0, sixes: 0, out: false, dismissal: null }
      batters.set(b.batter, bat)
    }
    bat.runs += b.runs
    if (b.extraType !== 'wide') bat.balls += 1
    if (b.runs === 4) bat.fours += 1
    if (b.runs === 6) bat.sixes += 1
    if (b.wicket) {
      bat.out = true
      bat.dismissal = `${b.wicketKind} b ${b.bowler}`
    }

    let bowl = bowlers.get(b.bowler)
    if (!bowl) {
      bowl = { name: b.bowler, balls: 0, overs: '0.0', runs: 0, wickets: 0, economy: 0 }
      bowlers.set(b.bowler, bowl)
    }
    if (b.legal) bowl.balls += 1
    const conceded = b.extraType === 'bye' || b.extraType === 'legbye' ? 0 : b.runs + b.extras
    bowl.runs += conceded
    if (b.wicket && b.wicketKind !== 'run out') bowl.wickets += 1
  }

  for (const bowl of bowlers.values()) {
    bowl.overs = formatOvers(bowl.balls)
    bowl.economy = bowl.balls ? round2((bowl.runs * 6) / bowl.balls) : 0
  }

  const complete =
    legalBalls >= maxOvers * 6 || wickets >= 10 || (target !== null && runs >= target)

  return {
    innings,
    battingTeam,
    runs,
    wickets,
    legalBalls,
    overs: formatOvers(legalBalls),
    runRate: legalBalls ? round2((runs * 6) / legalBalls) : 0,
    extras,
    target,
    complete,
    batters: [...batters.values()],
    bowlers: [...bowlers.values()]
  }
}
