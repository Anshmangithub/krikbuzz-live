import { useEffect, useRef, useState } from 'react'
import { chip, formatOvers, runRate } from '../lib/format'
import type { MatchState } from '../hooks/useMatch'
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
      <div className="card p-5">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="mt-4 h-14 w-44" />
        <Skeleton className="mt-4 h-8 w-full" />
      </div>
    )
  }

  const team = innings % 2 === 1 ? match.teamA : match.teamB
  const opponent = innings % 2 === 1 ? match.teamB : match.teamA
  const first = scorecard.find(c => c.innings === innings - 1)
  const needed = target !== null ? target - runs : null
  const ballsLeft = match.overs * 6 - legal
  const required = needed !== null && ballsLeft > 0 ? ((needed * 6) / ballsLeft).toFixed(2) : null
  const thisOver = last ? balls.filter(b => b.innings === last.innings && b.over === last.over) : []
  const overDone = !!last && last.legal && last.ball === 6

  return (
    <section className="card relative overflow-hidden p-5" aria-label="Live scoreboard">
      <div className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-brand/10 blur-3xl" />
      <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-muted">
        <span>
          {match.teamA} vs {match.teamB}
        </span>
        <span>Innings {((innings - 1) % 2) + 1}</span>
      </div>

      <div className="mt-3 flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
        <div>
          <div className="text-sm font-semibold text-muted">{team} batting</div>
          <div className="num mt-1 flex items-baseline gap-1 text-6xl font-black leading-none tracking-tight" role="status" aria-live="polite" aria-atomic="true">
            <span className={flashRuns ? 'flash' : ''}>{runs}</span>
            <span className="text-4xl text-muted">/</span>
            <span className={`text-4xl ${flashWkts ? 'flash' : ''}`}>{wickets}</span>
            <span className="sr-only">
              {runs} runs for {wickets} wickets in {formatOvers(legal)} overs
            </span>
          </div>
        </div>
        <dl className="num grid grid-cols-2 gap-x-5 gap-y-1 text-right text-sm">
          <dt className="text-muted">Overs</dt>
          <dd className="font-bold">
            {formatOvers(legal)}
            <span className="text-muted"> / {match.overs}</span>
          </dd>
          <dt className="text-muted">Run rate</dt>
          <dd className="font-bold">{runRate(runs, legal)}</dd>
          {required && (
            <>
              <dt className="text-muted">Req. rate</dt>
              <dd className="font-bold text-gold">{required}</dd>
            </>
          )}
        </dl>
      </div>

      {target !== null && needed !== null && (
        <p className="mt-3 rounded-xl bg-gold/10 px-3 py-2 text-sm font-semibold text-gold">
          {needed > 0
            ? `${team} need ${needed} run${needed === 1 ? '' : 's'} from ${ballsLeft} ball${ballsLeft === 1 ? '' : 's'} to beat ${opponent} (target ${target})`
            : `${team} have passed the target of ${target}`}
        </p>
      )}
      {first && target !== null && (
        <p className="mt-2 text-xs text-muted">
          {opponent} {first.runs}/{first.wickets} ({first.overs})
        </p>
      )}

      <div className="mt-4 flex items-center gap-2">
        <span className="text-xs font-bold uppercase tracking-wider text-muted">{overDone ? 'Last over' : 'This over'}</span>
        <ol className="flex flex-wrap gap-1.5" aria-label="Deliveries this over">
          {thisOver.length === 0 && <li className="text-sm text-muted">Waiting for the first ball…</li>}
          {thisOver.map(b => {
            const c = chip(b)
            return (
              <li key={b.seq} className={`slide num flex h-8 min-w-8 items-center justify-center rounded-full px-2 text-xs font-extrabold ${c.tone}`}>
                {c.label}
              </li>
            )
          })}
        </ol>
      </div>
    </section>
  )
}
