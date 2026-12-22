import { useState, type KeyboardEvent } from 'react'
import { Ask } from './components/Ask'
import { AuthDialog } from './components/AuthDialog'
import { Chat } from './components/Chat'
import { Feed } from './components/Feed'
import { Header } from './components/Header'
import { Sidebar, type Tab } from './components/Sidebar'
import { Predict } from './components/Predict'
import { Scorecard } from './components/Scorecard'
import { Scoreboard } from './components/Scoreboard'
import { ErrorState } from './components/ui'
import { useMatch } from './hooks/useMatch'
import { nextOver } from './lib/format'
import { useToast } from './lib/toast'

const MATCH_ID = 'demo'

const TABS = [
  { id: 'feed', label: 'Live', icon: 'M4 6h16M4 12h16M4 18h10', mobileOnly: true },
  { id: 'card', label: 'Scorecard', icon: 'M5 3h14v18H5zM9 8h6M9 12h6M9 16h4' },
  { id: 'predict', label: 'Predictions', icon: 'M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z' },
  { id: 'chat', label: 'Chat', icon: 'M21 12a8 8 0 0 1-11.6 7.1L3 21l1.9-5.4A8 8 0 1 1 21 12z' },
  { id: 'ask', label: 'Ask', icon: 'M9 9a3 3 0 1 1 4.5 2.6c-1 .6-1.5 1.2-1.5 2.4M12 18h.01' }
] as const


function TabBar({ tab, setTab, desktop }: { tab: Tab; setTab: (t: Tab) => void; desktop?: boolean }) {
  const tabs = TABS.filter(t => !desktop || !('mobileOnly' in t))
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = tabs.findIndex(t => t.id === tab)
    if (e.key === 'ArrowRight') setTab(tabs[(i + 1) % tabs.length].id)
    if (e.key === 'ArrowLeft') setTab(tabs[(i - 1 + tabs.length) % tabs.length].id)
  }
  const bar = (
    <div
      role="tablist"
      aria-label="Match sections"
      onKeyDown={onKey}
      className={desktop ? 'card mb-4 hidden gap-1 p-1.5 lg:flex' : 'flex'}
    >
      {tabs.map(t => (
        <button
          key={t.id}
          role="tab"
          aria-selected={tab === t.id}
          tabIndex={tab === t.id ? 0 : -1}
          onClick={() => setTab(t.id)}
          className={`flex flex-1 flex-col items-center gap-0.5 rounded-xl py-2 text-[11px] font-bold transition lg:flex-row lg:justify-center lg:gap-2 lg:py-3 lg:text-sm ${
            tab === t.id ? 'text-brand lg:bg-brand lg:text-[#02130d]' : 'text-muted hover:text-ink'
          }`}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d={t.icon} />
          </svg>
          {t.label}
        </button>
      ))}
    </div>
  )
  if (desktop) return bar
  return (
    <nav aria-label="Mobile sections" className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-bg/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
      {bar}
    </nav>
  )
}

export function App() {
  const toast = useToast()
  const [seed, setSeed] = useState({ text: '', n: 0 })
  const [tab, setTab] = useState<Tab>(() => {
    const h = location.hash.slice(1)
    return TABS.some(t => t.id === h) ? (h as Tab) : 'feed'
  })
  const { state, refresh } = useMatch(MATCH_ID, {
    onWicket: b => toast(`WICKET! ${b.outPlayer} ${b.wicketKind}, b ${b.bowler}`, 'wicket')
  })

  const last = state.balls.at(-1)
  const overs = state.match?.overs ?? 5
  const target = last ? nextOver(last, overs) : state.prediction
  const desktopTab: Exclude<Tab, 'feed'> = tab === 'feed' ? 'card' : tab

  const panel = (t: Tab) => {
    switch (t) {
      case 'card':
        return <Scorecard cards={state.scorecard} summaries={state.summaries} match={state.match} lastSeq={state.lastSeq} refresh={refresh} />
      case 'predict':
        return <Predict matchId={MATCH_ID} match={state.match} target={target} tick={state.overTick} leaderboard={state.leaderboard} refresh={refresh} />
      case 'chat':
        return <Chat matchId={MATCH_ID} messages={state.chat} />
      case 'ask':
        return <Ask matchId={MATCH_ID} seed={seed} />
      default:
        return null
    }
  }

  const search = (q: string) => {
    setSeed(x => ({ text: q, n: x.n + 1 }))
    setTab('ask')
  }

  return (
    <div className="min-h-screen pb-24 lg:pb-8 xl:grid xl:grid-cols-[230px_1fr] xl:pb-0">
      <Sidebar tab={tab} setTab={setTab} />
      <div className="min-w-0">
        <Header conn={state.conn} onSearch={search} />
        {state.conn === 'offline' && (
          <div role="status" className="bg-gold/15 px-4 py-2 text-center text-sm font-semibold text-gold">
            You're offline. Showing the last saved scorecard; live updates resume when you reconnect.
          </div>
        )}
        <main className="grid gap-4 px-4 py-4 lg:grid-cols-[1.05fr_1fr] lg:px-6 lg:py-5">
          <h1 className="sr-only">Krikbuzz Live match centre</h1>
          {state.error ? (
            <div className="lg:col-span-2">
              <ErrorState message={state.error} onRetry={refresh} />
            </div>
          ) : (
            <>
              <div className="min-w-0 space-y-4">
                <Scoreboard state={state} />
                <div className={tab === 'feed' ? 'block' : 'hidden lg:block'}>
                  <Feed balls={state.balls} match={state.match} loading={state.loading} />
                </div>
                <div className={`lg:hidden ${tab === 'feed' ? 'hidden' : 'block'}`}>{panel(tab)}</div>
              </div>
              <div className="hidden min-w-0 lg:block">
                <TabBar tab={desktopTab} setTab={setTab} desktop />
                {panel(desktopTab)}
              </div>
            </>
          )}
        </main>
      </div>
      <TabBar tab={tab} setTab={setTab} />
      <AuthDialog />
    </div>
  )
}
