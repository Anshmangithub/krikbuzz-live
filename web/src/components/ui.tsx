import type { ReactNode } from 'react'

export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`skeleton ${className}`} aria-hidden="true" />
}

export function Empty({ icon, title, hint }: { icon: string; title: string; hint?: string }) {
  return (
    <div className="flex flex-col items-center gap-1 px-4 py-10 text-center">
      <div className="text-3xl" aria-hidden="true">
        {icon}
      </div>
      <p className="font-semibold">{title}</p>
      {hint && <p className="text-sm text-muted">{hint}</p>}
    </div>
  )
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="card mx-auto mt-10 max-w-md p-8 text-center">
      <div className="text-4xl" aria-hidden="true">
        📡
      </div>
      <h2 className="mt-3 text-lg font-bold">Can't reach the match centre</h2>
      <p className="mt-1 text-sm text-muted">{message}</p>
      {onRetry && (
        <button className="btn btn-primary mt-5" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  )
}

export function Section({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) {
  return (
    <section className="card overflow-hidden">
      <header className="flex items-center justify-between border-b border-line px-4 py-3">
        <h2 className="text-sm font-bold uppercase tracking-wider text-muted">{title}</h2>
        {right}
      </header>
      {children}
    </section>
  )
}
