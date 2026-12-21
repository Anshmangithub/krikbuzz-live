import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'

interface Toast {
  id: number
  text: string
  tone: 'info' | 'wicket' | 'good'
}

const Ctx = createContext<(text: string, tone?: Toast['tone']) => void>(() => {})
export const useToast = () => useContext(Ctx)

const TONES = {
  info: 'border-line bg-panel text-ink',
  wicket: 'border-red-500/50 bg-red-950 text-red-100',
  good: 'border-brand/50 bg-emerald-950 text-emerald-100'
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const push = useCallback((text: string, tone: Toast['tone'] = 'info') => {
    const id = Date.now() + Math.random()
    setToasts(t => [...t.slice(-2), { id, text, tone }])
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 4500)
  }, [])
  const value = useMemo(() => push, [push])
  return (
    <Ctx.Provider value={value}>
      {children}
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 top-3 z-50 flex flex-col items-center gap-2 px-3"
      >
        {toasts.map(t => (
          <div key={t.id} className={`pop pointer-events-auto max-w-sm rounded-xl border px-4 py-2.5 text-sm shadow-xl ${TONES[t.tone]}`}>
            {t.text}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  )
}
