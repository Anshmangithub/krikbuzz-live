import { EventEmitter } from 'node:events'
import type { Ball } from './types.js'

export interface BusEvents {
  ball: [Ball]
  commentary: [{ matchId: string; seq: number; text: string }]
  overEnd: [{ matchId: string; innings: number; over: number }]
  overStart: [{ matchId: string; innings: number; over: number }]
  inningsEnd: [{ matchId: string; innings: number }]
}

class TypedBus extends EventEmitter {
  emit<K extends keyof BusEvents>(name: K, ...args: BusEvents[K]) {
    return super.emit(name, ...args)
  }
  on<K extends keyof BusEvents>(name: K, fn: (...args: BusEvents[K]) => void) {
    return super.on(name, fn as (...a: any[]) => void)
  }
}

export const bus = new TypedBus()
bus.setMaxListeners(0)
