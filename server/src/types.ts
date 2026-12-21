export type ExtraType = 'wide' | 'noball' | 'bye' | 'legbye'

export interface Ball {
  matchId: string
  seq: number
  innings: number
  over: number
  ball: number
  legal: boolean
  batter: string
  bowler: string
  runs: number
  extras: number
  extraType: ExtraType | null
  wicket: boolean
  wicketKind: string | null
  outPlayer: string | null
  commentary: string | null
  createdAt: string
}

export type Delivery = Omit<Ball, 'matchId' | 'seq' | 'commentary' | 'createdAt'>

export interface MatchInfo {
  id: string
  teamA: string
  teamB: string
  overs: number
  status: string
}

export interface Team {
  name: string
  players: string[]
}

export const BUCKETS = ['0-5', '6-10', '11+'] as const
export type Bucket = (typeof BUCKETS)[number]
