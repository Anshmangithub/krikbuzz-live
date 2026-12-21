import { chip, describe, formatOvers } from '../lib/format'
import type { Ball, MatchInfo } from '../types'
import { Empty, Section, Skeleton } from './ui'

interface Group {
  key: string
  innings: number
  over: number
  balls: Ball[]
}

function group(balls: Ball[]): Group[] {
  const groups: Group[] = []
  for (const b of [...balls].reverse()) {
    const key = `${b.innings}-${b.over}`
    const g = groups.at(-1)
    if (g && g.key === key) g.balls.push(b)
    else groups.push({ key, innings: b.innings, over: b.over, balls: [b] })
  }
  return groups
}

export function Feed({ balls, match, loading }: { balls: Ball[]; match: MatchInfo | null; loading: boolean }) {
  const groups = group(balls.slice(-60))

  return (
    <Section title="Ball by ball" right={<span className="text-xs text-muted">AI commentary</span>}>
      {loading ? (
        <div className="space-y-3 p-4">
          {[0, 1, 2, 3].map(i => (
            <Skeleton key={i} className="h-14 w-full" />
          ))}
        </div>
      ) : groups.length === 0 ? (
        <Empty icon="🏏" title="Play hasn't started" hint="The first ball will appear here the moment it's bowled." />
      ) : (
        <div className="scroll-thin max-h-[70vh] overflow-y-auto lg:max-h-[58vh]" role="feed" aria-label="Ball by ball commentary" aria-busy={loading}>
          {groups.map(g => {
            const runs = g.balls.reduce((s, b) => s + b.runs + b.extras, 0)
            const wkts = g.balls.filter(b => b.wicket).length
            const team = match ? (g.innings % 2 === 1 ? match.teamA : match.teamB) : ''
            return (
              <div key={g.key}>
                <div className="sticky top-0 z-10 flex items-center justify-between bg-panel2/95 px-4 py-1.5 text-xs font-bold uppercase tracking-wider text-muted backdrop-blur">
                  <span>
                    Over {g.over + 1} · {team}
                  </span>
                  <span className="num">
                    {runs} run{runs === 1 ? '' : 's'}
                    {wkts ? ` · ${wkts} wkt` : ''}
                  </span>
                </div>
                <ol>
                  {g.balls.map(b => {
                    const c = chip(b)
                    const fresh = Date.now() - new Date(b.createdAt).getTime() < 6000
                    return (
                      <li key={b.seq} className={`slide flex gap-3 border-b border-line/60 px-4 py-3 ${b.wicket ? 'bg-red-500/5' : ''}`}>
                        <div className="flex w-11 shrink-0 flex-col items-center gap-1.5">
                          <span className="num text-xs font-semibold text-muted">
                            {b.over}.{b.ball}
                          </span>
                          <span className={`num flex h-8 min-w-8 items-center justify-center rounded-full px-2 text-xs font-extrabold ${c.tone}`}>{c.label}</span>
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold">
                            {b.bowler} to {b.batter}
                            <span className={`ml-2 font-bold ${b.wicket ? 'text-red-400' : b.runs >= 4 ? 'text-brand' : 'text-muted'}`}>{describe(b)}</span>
                          </p>
                          {b.commentary ? (
                            <p className="mt-0.5 text-sm text-ink/80">{b.commentary}</p>
                          ) : fresh ? (
                            <Skeleton className="mt-1.5 h-3.5 w-3/4" />
                          ) : null}
                          <p className="num mt-1 text-xs text-muted">
                            {b.score.runs}/{b.score.wickets} after {formatOvers(b.score.legalBalls)} ov
                          </p>
                        </div>
                      </li>
                    )
                  })}
                </ol>
              </div>
            )
          })}
        </div>
      )}
    </Section>
  )
}
