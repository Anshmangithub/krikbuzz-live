import { useCallback, useEffect, useState } from 'react'
import { api, ApiError } from '../lib/api'
import { useAuth } from '../lib/auth'
import { useToast } from '../lib/toast'
import type { LeaderRow, MatchInfo, MyPrediction } from '../types'
import { Empty, Section } from './ui'

const BUCKETS = [
  { id: '0-5', label: '0–5', hint: 'quiet over' },
  { id: '6-10', label: '6–10', hint: 'par over' },
  { id: '11+', label: '11+', hint: 'big over' }
]

function pointsChip(p: MyPrediction) {
  if (p.points === null) return <span className="rounded-md bg-white/10 px-2 py-0.5 text-xs text-muted">pending</span>
  if (p.points === 10) return <span className="rounded-md bg-brand/20 px-2 py-0.5 text-xs font-bold text-brand">+10</span>
  if (p.points === 3) return <span className="rounded-md bg-gold/20 px-2 py-0.5 text-xs font-bold text-gold">+3</span>
  return <span className="rounded-md bg-red-500/15 px-2 py-0.5 text-xs font-bold text-red-300">0</span>
}

export function Predict({
  matchId,
  match,
  target,
  tick,
  leaderboard,
  refresh
}: {
  matchId: string
  match: MatchInfo | null
  target: { innings: number; over: number }
  tick: number
  leaderboard: LeaderRow[]
  refresh: () => void
}) {
  const { user, openDialog } = useAuth()
  const toast = useToast()
  const [mine, setMine] = useState<MyPrediction[]>([])
  const [busy, setBusy] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!user) return setMine([])
    try {
      setMine((await api<{ predictions: MyPrediction[] }>(`/api/matches/${matchId}/predictions/me`)).predictions)
    } catch {}
  }, [user, matchId])

  useEffect(() => {
    load()
  }, [load, tick])

  const current = mine.find(p => p.innings === target.innings && p.over === target.over)
  const team = match ? (target.innings % 2 === 1 ? match.teamA : match.teamB) : ''

  const pick = async (bucket: string) => {
    if (!user) return openDialog()
    setBusy(bucket)
    try {
      await api(`/api/matches/${matchId}/predictions`, { body: { innings: target.innings, over: target.over, bucket } })
      toast(`Locked in ${bucket} for over ${target.over + 1}`, 'good')
      await load()
    } catch (e) {
      const err = e as ApiError
      toast(err.status === 409 && err.body?.code === 'locked' ? 'That over has already started' : err.message)
      if (err.body?.code === 'locked') refresh()
      load()
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="space-y-4">
      <Section title="Predict the next over" right={<span className="text-xs text-muted">10 pts exact · 3 pts adjacent</span>}>
        <div className="p-4">
          <p className="text-sm text-muted">
            <strong className="text-ink">
              Over {target.over + 1}
            </strong>
            {team && <> · {team} batting</>}. How many runs will it produce? Locks when the over's first ball is bowled.
          </p>
          <div role="radiogroup" aria-label="Runs bucket for the next over" className="mt-4 grid grid-cols-3 gap-2">
            {BUCKETS.map(b => {
              const chosen = current?.bucket === b.id
              return (
                <button
                  key={b.id}
                  role="radio"
                  aria-checked={chosen}
                  disabled={!!current || busy !== null}
                  onClick={() => pick(b.id)}
                  className={`rounded-2xl border px-2 py-4 text-center transition ${
                    chosen ? 'border-brand bg-brand/15' : 'border-line bg-panel2 hover:border-brand/50 disabled:opacity-50'
                  }`}
                >
                  <div className="num text-2xl font-black">{b.label}</div>
                  <div className="text-xs text-muted">{busy === b.id ? 'saving…' : b.hint}</div>
                </button>
              )
            })}
          </div>
          <p className="mt-3 text-sm" role="status" aria-live="polite">
            {current ? (
              <span className="text-brand">Locked in: {current.bucket}. Result after the over.</span>
            ) : user ? (
              <span className="text-muted">Pick a range before the over starts.</span>
            ) : (
              <button className="font-semibold text-brand underline" onClick={openDialog}>
                Log in to make a prediction
              </button>
            )}
          </p>
        </div>
        {mine.length > 0 && (
          <ul className="border-t border-line px-4 py-2">
            {mine.slice(0, 5).map(p => (
              <li key={`${p.innings}-${p.over}`} className="flex items-center justify-between py-1.5 text-sm">
                <span className="text-muted">
                  Innings {((p.innings - 1) % 2) + 1} · Over {p.over + 1}
                </span>
                <span className="flex items-center gap-2">
                  <span className="num font-semibold">{p.bucket}</span>
                  {pointsChip(p)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Leaderboard" right={<span className="text-xs text-muted">live</span>}>
        {leaderboard.length === 0 ? (
          <Empty icon="🏆" title="No scores yet" hint="Predictions are scored when each over ends." />
        ) : (
          <ol className="divide-y divide-line/60">
            {leaderboard.slice(0, 10).map(r => (
              <li key={r.userId} className={`flex items-center gap-3 px-4 py-2.5 ${r.userId === user?.id ? 'bg-brand/10' : ''}`}>
                <span className={`num flex h-7 w-7 items-center justify-center rounded-full text-xs font-extrabold ${r.rank === 1 ? 'bg-gold text-black' : 'bg-white/10'}`}>{r.rank}</span>
                <span className="min-w-0 flex-1 truncate text-sm font-semibold">
                  {r.name}
                  {r.userId === user?.id && <span className="ml-1 text-xs text-brand">you</span>}
                </span>
                <span className="num text-xs text-muted">{r.correct}/{r.predictions} exact</span>
                <span className="num w-12 text-right text-sm font-black">{r.points}</span>
              </li>
            ))}
          </ol>
        )}
      </Section>
    </div>
  )
}
