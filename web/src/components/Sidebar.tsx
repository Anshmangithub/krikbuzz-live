import { useEffect, useState } from 'react'
import { disablePush, enablePush, pushEnabled, pushSupported } from '../lib/push'
import { useToast } from '../lib/toast'

export type Tab = 'feed' | 'card' | 'predict' | 'chat' | 'ask'

const ITEMS: { tab: Tab; label: string; icon: string }[] = [
  { tab: 'feed', label: 'Live', icon: 'M5 12a7 7 0 0 1 14 0M8.5 12a3.5 3.5 0 0 1 7 0M12 12h.01' },
  { tab: 'card', label: 'Scorecard', icon: 'M5 3h14v18H5zM9 8h6M9 12h6M9 16h4' },
  { tab: 'predict', label: 'Predictions', icon: 'M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM7 6H4v1a3 3 0 0 0 3 3M17 6h3v1a3 3 0 0 1-3 3' },
  { tab: 'chat', label: 'Fan chat', icon: 'M21 12a8 8 0 0 1-11.6 7.1L3 21l1.9-5.4A8 8 0 1 1 21 12z' },
  { tab: 'ask', label: 'Ask the match', icon: 'M9 9a3 3 0 1 1 4.5 2.6c-1 .6-1.5 1.2-1.5 2.4M12 18h.01' }
]

export function Sidebar({ tab, setTab }: { tab: Tab; setTab: (t: Tab) => void }) {
  const toast = useToast()
  const [alerts, setAlerts] = useState(false)

  useEffect(() => {
    pushEnabled().then(setAlerts).catch(() => {})
  }, [])

  const toggle = async () => {
    try {
      if (alerts) await disablePush()
      else await enablePush()
      setAlerts(!alerts)
      toast(alerts ? 'Wicket alerts off' : 'Wicket alerts on', 'good')
    } catch (e: any) {
      toast(e.message ?? 'Could not change alerts')
    }
  }

  return (
    <aside className="sticky top-0 hidden h-screen flex-col border-r border-line bg-[#06111f] px-4 py-6 xl:flex">
      <a href="/" className="flex items-center gap-2 px-2" aria-label="Krikbuzz Live home">
        <span className="text-2xl font-black italic tracking-tight">
          Krik<span className="text-brand">buzz</span>
        </span>
        <span className="rounded-full bg-brand px-2 py-0.5 text-[11px] font-extrabold text-[#02130d]">Live</span>
      </a>
      <nav aria-label="Sections" className="mt-8 flex flex-col gap-1.5">
        {ITEMS.map(i => (
          <button
            key={i.tab}
            onClick={() => setTab(i.tab)}
            aria-current={tab === i.tab ? 'page' : undefined}
            className={`flex items-center gap-3 rounded-xl px-4 py-3 text-left text-sm font-bold transition ${
              tab === i.tab ? 'bg-brand text-[#02130d]' : 'text-muted hover:bg-white/5 hover:text-ink'
            }`}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d={i.icon} />
            </svg>
            {i.label}
          </button>
        ))}
      </nav>
      {pushSupported() && (
        <div className="mt-auto rounded-2xl border border-line bg-gradient-to-br from-[#0b3a2c] to-[#0a1a2b] p-4">
          <p className="text-lg font-black leading-tight">
            Cricket
            <br />
            Never Stops
          </p>
          <p className="mt-2 text-xs text-muted">{alerts ? 'Wicket alerts are on' : 'Get an alert on every wicket'}</p>
          <button className="btn btn-primary mt-3 !px-3 !py-2" onClick={toggle} aria-pressed={alerts}>
            {alerts ? 'Turn off' : 'Turn on'}
          </button>
        </div>
      )}
    </aside>
  )
}
