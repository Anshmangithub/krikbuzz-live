import { useEffect, useRef, useState } from 'react'
import { formatOvers, runRate, shortName } from '../lib/format'
import type { MatchState } from '../hooks/useMatch'
import { Crest } from './Crest'
import { Skeleton } from './ui'

function useFlash(value: unknown) {
  const [on, setOn] = useState(false)
  const prev = useRef(value)
  useEffect(() => {
    if (prev.current === value) return
    prev.current = value
    setOn(true)
    const t = setTimeout(() => setOn(false), 600)
    return () => clearTimeout(t)
  }, [value])
  return on
}

export function Scoreboard({ state }: { state: MatchState }) {
  const { match, scorecard, balls } = state
  const last = balls.at(-1)
  const card = scorecard.at(-1)
  const innings = last?.innings ?? card?.innings ?? 1
  const live = last && last.innings === innings ? last.score : null
  const runs = live?.runs ?? card?.runs ?? 0
  const wickets = live?.wickets ?? card?.wickets ?? 0
  const legal = live?.legalBalls ?? card?.legalBalls ?? 0
  const target = live ? live.target : (card?.target ?? null)
  const flashRuns = useFlash(runs)
  const flashWkts = useFlash(wickets)

  if (!match) {
    return (
      <div className="card p-6">
        <Skeleton className="h-6 w-32" />
        <Skeleton className="mx-auto mt-6 h-16 w-52" />
        <Skeleton className="mt-6 h-10 w-full" />
      </div>
    )
  }

  const firstBatting = innings % 2 === 1
  const batting = firstBatting ? match.teamA : match.teamB
  const opponent = firstBatting ? match.teamB : match.teamA
  const first = scorecard.find(c => c.innings === innings - 1)
  const needed = target !== null ? target - runs : null
  const ballsLeft = match.overs * 6 - legal
  const required = needed !== null && ballsLeft > 0 ? ((needed * 6) / ballsLeft).toFixed(2) : null

  const side = (name: string, s: 'a' | 'b') => {
    const isBatting = name === batting
    const done = name === opponent && first ? first : null
    return (
      <div className="flex min-w-0 flex-col items-center gap-1.5 text-center">
        <Crest side={s} size={72} dim={!isBatting} />
        <p className="text-lg font-black leading-none">{shortName(name)}</p>
        <p className="hidden max-w-full truncate text-xs font-semibold text-muted sm:block">{name}</p>
        {done && (
          <p className="num text-xs font-semibold text-muted">
            {done.runs}/{done.wickets} ({done.overs})
          </p>
        )}
        {isBatting && <span className="rounded-full bg-brand/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-brand">batting</span>}
      </div>
    )
  }

  return (
    <section className="card hero relative overflow-hidden p-5 sm:p-6" aria-label="Live scoreboard">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-2 rounded-full border border-line bg-black/30 px-3 py-1.5 text-sm font-bold">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="#ffc857" aria-hidden="true">
            <path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z" />
          </svg>
          Krikbuzz T5 League
        </span>
        <span className="text-xs font-bold uppercase tracking-wider text-muted">Innings {((innings - 1) % 2) + 1}</span>
      </div>

      <div className="mt-5 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
        {side(match.teamA, 'a')}
        <div className="text-center">
          <div className="num flex items-baseline justify-center gap-1 font-black leading-none tracking-tight" role="status" aria-live="polite" aria-atomic="true">
            <span className={`text-6xl sm:text-7xl ${flashRuns ? 'flash' : ''}`}>{runs}</span>
            <span className="text-4xl text-muted">/</span>
            <span className={`text-5xl ${flashWkts ? 'flash' : ''}`}>{wickets}</span>
            <span className="sr-only">
              {batting} {runs} runs for {wickets} wickets in {formatOvers(legal)} overs
            </span>
          </div>
          <p className="num mt-2 text-lg font-semibold text-muted">({formatOvers(legal)} ov)</p>
        </div>
        {side(match.teamB, 'b')}
      </div>

      <p className="num mt-4 text-center text-sm text-muted">
        Run Rate: <span className="font-bold text-ink">{runRate(runs, legal)}</span>
        {target !== null && (
          <>
            <span className="mx-2">|</span>Target: <span className="font-bold text-ink">{target}</span>
          </>
        )}
        {required && (
          <>
            <span className="mx-2">|</span>Req: <span className="font-bold text-gold">{required}</span>
          </>
        )}
      </p>

      <div className="mx-auto mt-4 flex max-w-xl items-center justify-center gap-2 rounded-2xl border border-gold/20 bg-black/35 px-4 py-3 text-center text-sm font-bold text-gold">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="shrink-0">
          <path d="M13 2 4 14h7l-1 8 9-12h-7z" />
        </svg>
        {target !== null && needed !== null
          ? needed > 0
            ? `${batting} need ${needed} run${needed === 1 ? '' : 's'} from ${ballsLeft} ball${ballsLeft === 1 ? '' : 's'} to win`
            : `${batting} have passed the target of ${target}`
          : `${batting} are setting the target`}
      </div>
    </section>
  )
}
