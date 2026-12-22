import { useState } from 'react'
import { chip, describe, formatOvers, shortName } from '../lib/format'
import type { Ball, MatchInfo } from '../types'
import { Empty, Section, Skeleton } from './ui'

function Strip({ balls }: { balls: Ball[] }) {
  const [more, setMore] = useState(false)
  const shown = balls.slice(more ? -12 : -5)
  return (
    <section className="card p-4" aria-label="Recent deliveries">
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-lg font-extrabold">
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand text-[#02130d]" aria-hidden="true">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><circle cx="12" cy="12" r="6" /></svg>
          </span>
          Ball by Ball
        </h2>
        <button className="flex items-center gap-1 text-sm font-semibold text-muted hover:text-ink" onClick={() => setMore(m => !m)} aria-expanded={more}>
          Last {more ? 12 : 5} balls
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true" className={more ? '' : 'rotate-180'}>
            <path d="m6 15 6-6 6 6" />
          </svg>
        </button>
      </div>
      <ol className="mt-4 flex flex-wrap gap-3" aria-label="Last deliveries, oldest first">
        {shown.length === 0 && <li className="text-sm text-muted">Waiting for the first ball…</li>}
        {shown.map(b => {
          const c = chip(b)
          return (
            <li key={b.seq} className={`slide num flex h-12 min-w-12 items-center justify-center rounded-full px-3 text-lg font-extrabold ${c.tone}`} aria-label={describe(b)}>
              {c.label}
            </li>
          )
        })}
      </ol>
    </section>
  )
}

export function Feed({ balls, match, loading }: { balls: Ball[]; match: MatchInfo | null; loading: boolean }) {
  const items = [...balls.slice(-60)].reverse()

  return (
    <div className="space-y-4">
      <Strip balls={balls} />
      <Section title="Live commentary" right={<span className="text-xs font-semibold text-brand">AI generated</span>}>
        {loading ? (
          <div className="space-y-3 p-4">
            {[0, 1, 2, 3].map(i => (
              <Skeleton key={i} className="h-14 w-full" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <Empty icon="🏏" title="Play hasn't started" hint="The first ball will appear here the moment it's bowled." />
        ) : (
          <ol tabIndex={0} className="scroll-thin relative max-h-[62vh] overflow-y-auto px-4 py-2 lg:max-h-[52vh]" aria-label="Ball by ball commentary" aria-busy={loading}>
            <span className="absolute bottom-4 left-[2.15rem] top-4 w-px bg-line" aria-hidden="true" />
            {items.map(b => {
              const c = chip(b)
              const team = match ? shortName(b.innings % 2 === 1 ? match.teamA : match.teamB) : ''
              const fresh = Date.now() - new Date(b.createdAt).getTime() < 6000
              return (
                <li key={b.seq} data-seq={b.seq} className={`slide relative flex items-start gap-3 rounded-xl py-3 pr-2 ${b.wicket ? 'bg-wicket/5' : ''}`}>
                  <span className={`relative z-10 ml-[0.9rem] mt-2.5 h-2.5 w-2.5 shrink-0 rounded-full ring-4 ring-panel ${b.wicket ? 'bg-wicket' : 'bg-four'}`} aria-hidden="true" />
                  <span className="num mt-1.5 w-12 shrink-0 text-sm text-muted">{b.over}.{b.ball} ov</span>
                  <span className={`num flex h-9 min-w-9 shrink-0 items-center justify-center rounded-full px-2 text-sm font-extrabold ${c.tone}`}>{c.label}</span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-bold">
                        {b.bowler} to {b.batter}
                        <span className={`ml-2 font-bold ${b.wicket ? 'text-wicket' : b.runs === 6 ? 'text-brand' : b.runs === 4 ? 'text-four' : 'text-muted'}`}>{describe(b)}</span>
                      </p>
                      <span className="num hidden shrink-0 text-sm font-bold sm:block">
                        {team} {b.score.runs}/{b.score.wickets}
                      </span>
                    </div>
                    {b.commentary ? (
                      <p className="mt-0.5 text-sm text-muted">{b.commentary}</p>
                    ) : fresh ? (
                      <Skeleton className="mt-1.5 h-3.5 w-3/4" />
                    ) : null}
                    <p className="num mt-0.5 text-xs text-muted sm:hidden">
                      {team} {b.score.runs}/{b.score.wickets} · {formatOvers(b.score.legalBalls)} ov
                    </p>
                  </div>
                </li>
              )
            })}
          </ol>
        )}
      </Section>
    </div>
  )
}
