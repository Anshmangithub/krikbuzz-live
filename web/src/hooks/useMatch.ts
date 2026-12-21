import { useCallback, useEffect, useReducer, useRef } from 'react'
import { api } from '../lib/api'
import type { Ball, ChatMessage, Conn, InningsCard, LeaderRow, MatchInfo, Snapshot, Summary } from '../types'

export interface MatchState {
  loading: boolean
  error: string | null
  conn: Conn
  match: MatchInfo | null
  scorecard: InningsCard[]
  balls: Ball[]
  prediction: { innings: number; over: number }
  chat: ChatMessage[]
  leaderboard: LeaderRow[]
  summaries: Summary[]
  lastSeq: number
  overTick: number
}

type Action =
  | { type: 'snapshot'; snap: Snapshot }
  | { type: 'error'; message: string }
  | { type: 'conn'; conn: Conn }
  | { type: 'ball'; ball: Ball }
  | { type: 'commentary'; seq: number; text: string }
  | { type: 'chatLoaded'; messages: ChatMessage[] }
  | { type: 'chat'; message: ChatMessage }
  | { type: 'leaderboard'; leaderboard: LeaderRow[] }
  | { type: 'summaries'; summaries: Summary[] }
  | { type: 'summary'; summary: Summary }
  | { type: 'overTick' }

const MAX_BALLS = 160

const initial: MatchState = {
  loading: true,
  error: null,
  conn: 'connecting',
  match: null,
  scorecard: [],
  balls: [],
  prediction: { innings: 1, over: 0 },
  chat: [],
  leaderboard: [],
  summaries: [],
  lastSeq: 0,
  overTick: 0
}

function reducer(s: MatchState, a: Action): MatchState {
  switch (a.type) {
    case 'snapshot': {
      const known = new Map(s.balls.map(b => [b.seq, b]))
      for (const b of a.snap.recent) known.set(b.seq, known.get(b.seq) ?? b)
      const balls = [...known.values()].sort((x, y) => x.seq - y.seq).slice(-MAX_BALLS)
      return {
        ...s,
        loading: false,
        error: null,
        match: a.snap.match,
        scorecard: a.snap.scorecard,
        balls,
        prediction: s.lastSeq > a.snap.lastSeq ? s.prediction : a.snap.prediction,
        lastSeq: Math.max(s.lastSeq, a.snap.lastSeq)
      }
    }
    case 'error':
      return { ...s, loading: false, error: s.match ? null : a.message }
    case 'conn':
      return { ...s, conn: a.conn }
    case 'ball': {
      if (a.ball.seq <= s.lastSeq) return s
      return { ...s, balls: [...s.balls, a.ball].slice(-MAX_BALLS), lastSeq: a.ball.seq }
    }
    case 'commentary':
      return {
        ...s,
        balls: s.balls.map(b => (b.seq === a.seq ? { ...b, commentary: a.text } : b))
      }
    case 'chatLoaded': {
      const ids = new Set(a.messages.map(m => m.id))
      return { ...s, chat: [...a.messages, ...s.chat.filter(m => !ids.has(m.id))].slice(-150) }
    }
    case 'chat':
      return s.chat.some(m => m.id === a.message.id) ? s : { ...s, chat: [...s.chat, a.message].slice(-150) }
    case 'leaderboard':
      return { ...s, leaderboard: a.leaderboard }
    case 'summaries':
      return { ...s, summaries: a.summaries }
    case 'summary': {
      const rest = s.summaries.filter(x => x.innings !== a.summary.innings)
      return { ...s, summaries: [...rest, a.summary].sort((x, y) => x.innings - y.innings).slice(-4) }
    }
    case 'overTick':
      return { ...s, overTick: s.overTick + 1 }
  }
}

export interface MatchEvents {
  onWicket?: (b: Ball) => void
}

export function useMatch(matchId: string, events: MatchEvents = {}) {
  const [state, dispatch] = useReducer(reducer, initial)
  const lastSeq = useRef(0)
  const eventsRef = useRef(events)
  const socket = useRef<WebSocket | null>(null)
  const refreshTimer = useRef<number>(0)
  eventsRef.current = events
  lastSeq.current = state.lastSeq

  const loadSnapshot = useCallback(async () => {
    try {
      dispatch({ type: 'snapshot', snap: await api<Snapshot>(`/api/matches/${matchId}`) })
    } catch (e: any) {
      dispatch({ type: 'error', message: e.message })
    }
  }, [matchId])

  const refresh = useCallback(() => {
    clearTimeout(refreshTimer.current)
    refreshTimer.current = window.setTimeout(loadSnapshot, 600)
  }, [loadSnapshot])

  const loadExtras = useCallback(async () => {
    const [chat, board, sums] = await Promise.allSettled([
      api<{ messages: ChatMessage[] }>(`/api/matches/${matchId}/chat`),
      api<{ leaderboard: LeaderRow[] }>(`/api/matches/${matchId}/leaderboard`),
      api<{ summaries: Summary[] }>(`/api/matches/${matchId}/summaries`)
    ])
    if (chat.status === 'fulfilled') dispatch({ type: 'chatLoaded', messages: chat.value.messages })
    if (board.status === 'fulfilled') dispatch({ type: 'leaderboard', leaderboard: board.value.leaderboard })
    if (sums.status === 'fulfilled') dispatch({ type: 'summaries', summaries: sums.value.summaries })
  }, [matchId])

  useEffect(() => {
    let closed = false
    let attempt = 0
    let retry = 0

    const connect = () => {
      if (closed) return
      const proto = location.protocol === 'https:' ? 'wss' : 'ws'
      const ws = new WebSocket(`${proto}://${location.host}/ws?matchId=${matchId}&since=${lastSeq.current}`)
      socket.current = ws

      ws.onmessage = ev => {
        const m = JSON.parse(ev.data)
        switch (m.type) {
          case 'ready':
            attempt = 0
            dispatch({ type: 'conn', conn: 'live' })
            loadSnapshot()
            loadExtras()
            break
          case 'ball':
            dispatch({ type: 'ball', ball: m })
            if (m.wicket && m.seq > lastSeq.current) eventsRef.current.onWicket?.(m)
            refresh()
            break
          case 'commentary':
            dispatch({ type: 'commentary', seq: m.seq, text: m.text })
            break
          case 'chat':
            dispatch({ type: 'chat', message: m.message })
            break
          case 'leaderboard':
            dispatch({ type: 'leaderboard', leaderboard: m.leaderboard })
            dispatch({ type: 'overTick' })
            break
          case 'summary':
            dispatch({ type: 'summary', summary: { innings: m.innings, summary: m.summary, highlights: m.highlights } })
            break
          case 'overStart':
          case 'overEnd':
            dispatch({ type: 'overTick' })
            break
        }
      }

      ws.onclose = () => {
        if (closed) return
        dispatch({ type: 'conn', conn: navigator.onLine ? 'reconnecting' : 'offline' })
        const delay = Math.min(5000, 400 * 2 ** attempt++) * (0.7 + Math.random() * 0.6)
        retry = window.setTimeout(connect, delay)
      }
      ws.onerror = () => ws.close()
    }

    loadSnapshot().then(() => {
      loadExtras()
      connect()
    })

    const wake = () => {
      const ws = socket.current
      if (!ws || ws.readyState === WebSocket.CLOSED) {
        clearTimeout(retry)
        attempt = 0
        connect()
      }
    }
    const onVisible = () => document.visibilityState === 'visible' && wake()
    const onOnline = () => wake()
    const onOffline = () => dispatch({ type: 'conn', conn: 'offline' })
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)

    return () => {
      closed = true
      clearTimeout(retry)
      clearTimeout(refreshTimer.current)
      socket.current?.close()
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [matchId, loadSnapshot, loadExtras, refresh])

  return { state, refresh: loadSnapshot, loadExtras }
}
