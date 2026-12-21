export interface Score {
  runs: number
  wickets: number
  legalBalls: number
  target: number | null
}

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
  extraType: 'wide' | 'noball' | 'bye' | 'legbye' | null
  wicket: boolean
  wicketKind: string | null
  outPlayer: string | null
  commentary: string | null
  score: Score
  createdAt: string
}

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

export interface MatchInfo {
  id: string
  teamA: string
  teamB: string
  overs: number
  status: string
  lastSeq: number
}

export interface Snapshot {
  match: MatchInfo
  scorecard: InningsCard[]
  position: { innings: number; over: number; started: boolean; done: boolean }
  lastSeq: number
  recent: Ball[]
  prediction: { innings: number; over: number }
}

export interface User {
  id: string
  email: string
  name: string
  role: 'fan' | 'admin'
}

export interface ChatMessage {
  id: number
  userId: string
  name: string
  text: string
  createdAt: string
}

export interface LeaderRow {
  rank: number
  userId: string
  name: string
  points: number
  predictions: number
  correct: number
}

export interface Summary {
  innings: number
  summary: string
  highlights: string[]
}

export interface MyPrediction {
  innings: number
  over: number
  bucket: string
  points: number | null
}

export type Conn = 'connecting' | 'live' | 'reconnecting' | 'offline'
