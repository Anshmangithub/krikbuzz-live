import { EventEmitter } from 'node:events'
import type { Ball, Delivery, Score } from './types.js'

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

export interface PlannedBall {
  ordinal: number
  d: Delivery
  score: Score
}

export interface BusEvents {
  ball: [Ball]
  commentary: [{ matchId: string; seq: number; text: string }]
  overStart: [{ matchId: string; innings: number; over: number }]
  overEnd: [{ matchId: string; innings: number; over: number }]
  inningsEnd: [{ matchId: string; innings: number }]
  chat: [{ matchId: string; message: ChatMessage }]
  leaderboard: [{ matchId: string; leaderboard: LeaderRow[] }]
  summary: [{ matchId: string; innings: number; summary: string; highlights: string[] }]
  plan: [{ matchId: string; innings: number; steps: PlannedBall[] }]
}

export type EventName = keyof BusEvents

export const EVENT_NAMES: EventName[] = [
  'ball', 'commentary', 'overStart', 'overEnd', 'inningsEnd', 'chat', 'leaderboard', 'summary'
]

export class TypedBus extends EventEmitter {
  constructor() {
    super()
    this.setMaxListeners(0)
  }
  emit<K extends EventName>(name: K, ...args: BusEvents[K]) {
    return super.emit(name, ...args)
  }
  on<K extends EventName>(name: K, fn: (...args: BusEvents[K]) => void) {
    return super.on(name, fn as (...a: any[]) => void)
  }
}

export const bus = new TypedBus()
export const fanout = new TypedBus()
