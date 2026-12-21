import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useAuth } from '../lib/auth'
import { disablePush, enablePush, pushEnabled, pushSupported } from '../lib/push'
import { useToast } from '../lib/toast'
import type { Conn } from '../types'

const CONN: Record<Conn, { label: string; dot: string; tone: string }> = {
  live: { label: 'Live', dot: 'bg-brand live-dot', tone: 'border-brand/50 bg-brand/10 text-brand' },
  connecting: { label: 'Connecting', dot: 'bg-gold', tone: 'border-gold/40 bg-gold/10 text-gold' },
  reconnecting: { label: 'Reconnecting', dot: 'bg-gold', tone: 'border-gold/40 bg-gold/10 text-gold' },
  offline: { label: 'Offline', dot: 'bg-wicket', tone: 'border-wicket/40 bg-wicket/10 text-wicket' }
}

export function Header({ conn, onSearch }: { conn: Conn; onSearch: (q: string) => void }) {
  const { user, openDialog, logout } = useAuth()
  const toast = useToast()
  const [alerts, setAlerts] = useState(false)
  const [busy, setBusy] = useState(false)
  const [menu, setMenu] = useState(false)
  const [q, setQ] = useState('')
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    pushEnabled().then(setAlerts).catch(() => {})
  }, [])

  useEffect(() => {
    if (!menu) return
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setMenu(false)
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setMenu(false)
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', esc)
    }
  }, [menu])

  const toggleAlerts = async () => {
    setBusy(true)
    try {
      if (alerts) await disablePush()
      else await enablePush()
      setAlerts(!alerts)
      toast(alerts ? 'Wicket alerts off' : 'Wicket alerts on', 'good')
    } catch (e: any) {
      toast(e.message ?? 'Could not change alerts')
    } finally {
      setBusy(false)
    }
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!q.trim()) return
    onSearch(q.trim())
    setQ('')
  }

  const c = CONN[conn]
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-bg/85 backdrop-blur">
      <div className="flex items-center gap-3 px-4 py-3 lg:px-6">
        <a href="/" className="flex items-center gap-2 xl:hidden" aria-label="Krikbuzz Live home">
          <span className="text-xl font-black italic tracking-tight">
            Krik<span className="text-brand">buzz</span>
          </span>
          <span className="rounded-full bg-brand px-2 py-0.5 text-[11px] font-extrabold text-[#02130d]">Live</span>
        </a>

        <form onSubmit={submit} role="search" className="relative ml-2 hidden max-w-xl flex-1 md:block">
          <label htmlFor="search" className="sr-only">Search or ask about the match</label>
          <svg className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input
            id="search"
            value={q}
            onChange={e => setQ(e.target.value)}
            placeholder="Ask the match: top scorer, Carter's runs, the chase…"
            className="w-full rounded-full border border-line bg-panel py-3 pl-11 pr-4 text-sm text-ink placeholder:text-muted"
          />
        </form>

        <div className="ml-auto flex items-center gap-2.5">
          <div className={`flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-bold ${c.tone}`} role="status" aria-label={`Connection: ${c.label}`}>
            <span className={`h-2.5 w-2.5 rounded-full ${c.dot}`} />
            {c.label}
          </div>
          {pushSupported() && (
            <button
              className={`btn btn-ghost relative !rounded-full !px-3 !py-3 ${alerts ? '!border-brand/60 !text-brand' : ''}`}
              onClick={toggleAlerts}
              disabled={busy}
              aria-pressed={alerts}
              aria-label="Wicket notifications"
              title="Wicket notifications"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
                <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
              </svg>
              {alerts && <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-brand" />}
            </button>
          )}
          {user ? (
            <div className="relative" ref={box}>
              <button
                onClick={() => setMenu(m => !m)}
                aria-haspopup="menu"
                aria-expanded={menu}
                aria-label="Account menu"
                className="flex h-11 w-11 items-center justify-center rounded-full bg-gradient-to-br from-[#3685ff] to-[#1d4fd8] text-lg font-extrabold"
              >
                {user.name.slice(0, 1).toUpperCase()}
              </button>
              {menu && (
                <div role="menu" className="card pop absolute right-0 mt-2 w-56 p-2 shadow-2xl">
                  <div className="px-3 py-2">
                    <p className="truncate font-bold">{user.name}</p>
                    <p className="truncate text-xs text-muted">{user.email}</p>
                    {user.role === 'admin' && <span className="mt-1 inline-block rounded bg-gold/20 px-1.5 py-0.5 text-[10px] font-bold text-gold">ADMIN</span>}
                  </div>
                  <button role="menuitem" className="btn btn-ghost mt-1 w-full" onClick={() => (setMenu(false), logout())}>
                    Log out
                  </button>
                </div>
              )}
            </div>
          ) : (
            <button className="btn btn-primary" onClick={openDialog}>
              Log in
            </button>
          )}
        </div>
      </div>
    </header>
  )
}
