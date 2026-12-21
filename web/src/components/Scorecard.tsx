import { useEffect, useState } from 'react'
import type { InningsCard, MatchInfo, Summary } from '../types'
import { Empty, Section } from './ui'

export function Scorecard({
  cards,
  summaries,
  match,
  lastSeq,
  refresh
}: {
  cards: InningsCard[]
  summaries: Summary[]
  match: MatchInfo | null
  lastSeq: number
  refresh: () => void
}) {
  const [pick, setPick] = useState<number | null>(null)
  useEffect(() => {
    const t = setTimeout(refresh, 400)
    return () => clearTimeout(t)
  }, [lastSeq])

  if (!cards.length) return <Section title="Scorecard"><Empty icon="📋" title="No scorecard yet" hint="It fills in as the first overs are bowled." /></Section>

  const current = cards.find(c => c.innings === pick) ?? cards.at(-1)!
  const summary = summaries.find(s => s.innings === current.innings)

  return (
    <div className="space-y-4">
      <Section
        title="Scorecard"
        right={
          <div role="tablist" aria-label="Innings" className="flex gap-1">
            {cards.map(c => (
              <button
                key={c.innings}
                role="tab"
                aria-selected={c.innings === current.innings}
                className={`rounded-lg px-3 py-1 text-xs font-bold ${c.innings === current.innings ? 'bg-brand text-black' : 'bg-white/5 text-muted'}`}
                onClick={() => setPick(c.innings)}
              >
                {c.battingTeam.split(' ')[0]}
              </button>
            ))}
          </div>
        }
      >
        <div className="px-4 pt-4">
          <div className="num text-2xl font-black">
            {current.runs}/{current.wickets}
            <span className="ml-2 text-sm font-semibold text-muted">
              ({current.overs} ov, RR {current.runRate.toFixed(2)}
              {current.complete ? ', innings complete' : ''})
            </span>
          </div>
        </div>
        <div className="overflow-x-auto px-2 py-3">
          <table className="num w-full min-w-[420px] text-sm">
            <caption className="sr-only">Batting for {current.battingTeam}</caption>
            <thead className="text-xs uppercase text-muted">
              <tr>
                <th scope="col" className="px-2 py-1 text-left">Batter</th>
                <th scope="col" className="px-2 py-1 text-right">R</th>
                <th scope="col" className="px-2 py-1 text-right">B</th>
                <th scope="col" className="px-2 py-1 text-right">4s</th>
                <th scope="col" className="px-2 py-1 text-right">6s</th>
                <th scope="col" className="px-2 py-1 text-right">SR</th>
              </tr>
            </thead>
            <tbody>
              {current.batters.map(b => (
                <tr key={b.name} className="border-t border-line/60">
                  <th scope="row" className="px-2 py-2 text-left font-semibold">
                    {b.name}
                    <div className="text-xs font-normal text-muted">{b.out ? b.dismissal : 'batting'}</div>
                  </th>
                  <td className="px-2 text-right font-extrabold">{b.runs}</td>
                  <td className="px-2 text-right">{b.balls}</td>
                  <td className="px-2 text-right">{b.fours}</td>
                  <td className="px-2 text-right">{b.sixes}</td>
                  <td className="px-2 text-right text-muted">{b.balls ? ((b.runs * 100) / b.balls).toFixed(0) : '0'}</td>
                </tr>
              ))}
              <tr className="border-t border-line/60 text-muted">
                <th scope="row" className="px-2 py-2 text-left font-semibold">Extras</th>
                <td className="px-2 text-right font-bold">{current.extras}</td>
                <td colSpan={4} />
              </tr>
            </tbody>
          </table>
        </div>
        <div className="overflow-x-auto border-t border-line px-2 py-3">
          <table className="num w-full min-w-[420px] text-sm">
            <caption className="sr-only">Bowling figures</caption>
            <thead className="text-xs uppercase text-muted">
              <tr>
                <th scope="col" className="px-2 py-1 text-left">Bowler</th>
                <th scope="col" className="px-2 py-1 text-right">O</th>
                <th scope="col" className="px-2 py-1 text-right">R</th>
                <th scope="col" className="px-2 py-1 text-right">W</th>
                <th scope="col" className="px-2 py-1 text-right">Econ</th>
              </tr>
            </thead>
            <tbody>
              {current.bowlers.map(b => (
                <tr key={b.name} className="border-t border-line/60">
                  <th scope="row" className="px-2 py-2 text-left font-semibold">{b.name}</th>
                  <td className="px-2 text-right">{b.overs}</td>
                  <td className="px-2 text-right">{b.runs}</td>
                  <td className="px-2 text-right font-extrabold">{b.wickets}</td>
                  <td className="px-2 text-right text-muted">{b.economy.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      {summary && (
        <Section title="AI innings summary">
          <div className="space-y-3 p-4">
            <p className="text-sm">{summary.summary}</p>
            <ul className="space-y-2">
              {summary.highlights.map((h, i) => (
                <li key={i} className="flex gap-2 text-sm">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand/20 text-xs font-bold text-brand">{i + 1}</span>
                  {h}
                </li>
              ))}
            </ul>
          </div>
        </Section>
      )}
      {match && <p className="px-1 text-center text-xs text-muted">{match.teamA} vs {match.teamB}, {match.overs} overs per side</p>}
    </div>
  )
}
