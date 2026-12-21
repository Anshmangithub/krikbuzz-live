import { useEffect, useState } from 'react'
import { useAuth } from '../lib/auth'
import { disablePush, enablePush, pushEnabled, pushSupported } from '../lib/push'
import { useToast } from '../lib/toast'
import type { Conn } from '../types'

const CONN: Record<Conn, { label: string; dot: string }> = {
  live: { label: 'LIVE', dot: 'bg-brand live-dot' },
  connecting: { label: 'Connecting', dot: 'bg-gold' },
  reconnecting: { label: 'Reconnecting', dot: 'bg-gold' },
  offline: { label: 'Offline', dot: 'bg-red-500' }
}

export function Header({ conn }: { conn: Conn }) {
  const { user, openDialog, logout } = useAuth()
  const toast = useToast()
  const [alerts, setAlerts] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    pushEnabled().then(setAlerts).catch(() => {})
  }, [])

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

  const c = CONN[conn]
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-bg/85 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3">
        <div className="flex items-center gap-2">
          <img src="/favicon.svg" alt="" className="h-8 w-8" />
          <span className="text-lg font-extrabold tracking-tight">
            Krik<span className="text-brand">buzz</span> <span className="font-semibold text-muted">Live</span>
          </span>
        </div>
        <div
          className="ml-auto flex items-center gap-2 rounded-full border border-line bg-panel px-3 py-1 text-xs font-bold"
          role="status"
          aria-label={`Connection: ${c.label}`}
        >
          <span className={`h-2 w-2 rounded-full ${c.dot}`} />
          {c.label}
        </div>
        {pushSupported() && (
          <button
            className={`btn btn-ghost !px-3 ${alerts ? '!border-brand/60 !text-brand' : ''}`}
            onClick={toggleAlerts}
            disabled={busy}
            aria-pressed={alerts}
            aria-label="Wicket notifications"
            title="Wicket notifications"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
              <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
            </svg>
          </button>
        )}
        {user ? (
          <div className="flex items-center gap-2">
            <span className="hidden max-w-[9rem] truncate text-sm font-semibold sm:block">
              {user.name}
              {user.role === 'admin' && <span className="ml-1 rounded bg-gold/20 px-1.5 py-0.5 text-[10px] text-gold">ADMIN</span>}
            </span>
            <button className="btn btn-ghost !px-3" onClick={logout}>
              Log out
            </button>
          </div>
        ) : (
          <button className="btn btn-primary" onClick={openDialog}>
            Log in
          </button>
        )}
      </div>
    </header>
  )
}
