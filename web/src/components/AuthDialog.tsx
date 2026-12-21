import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useAuth } from '../lib/auth'

export function AuthDialog() {
  const { dialog, closeDialog, login, signup } = useAuth()
  const [mode, setMode] = useState<'login' | 'signup'>('login')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const first = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!dialog) return
    setError('')
    first.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeDialog()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [dialog, mode, closeDialog])

  if (!dialog) return null

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    setBusy(true)
    setError('')
    try {
      if (mode === 'login') await login(String(f.get('email')), String(f.get('password')))
      else await signup(String(f.get('name')), String(f.get('email')), String(f.get('password')))
    } catch (err: any) {
      setError(err.body?.issues?.join(', ') ?? err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-4" onMouseDown={closeDialog}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="auth-title"
        className="card pop w-full max-w-sm rounded-b-none p-6 sm:rounded-b-[18px]"
        onMouseDown={e => e.stopPropagation()}
      >
        <h2 id="auth-title" className="text-xl font-extrabold">
          {mode === 'login' ? 'Welcome back' : 'Join the match'}
        </h2>
        <p className="mt-1 text-sm text-muted">Predict overs, chat with fans and climb the leaderboard.</p>
        <form onSubmit={submit} className="mt-5 flex flex-col gap-3">
          {mode === 'signup' && (
            <label className="text-sm font-semibold">
              Name
              <input ref={first} name="name" className="input mt-1" autoComplete="nickname" required maxLength={50} />
            </label>
          )}
          <label className="text-sm font-semibold">
            Email
            <input ref={mode === 'login' ? first : undefined} name="email" type="email" className="input mt-1" autoComplete="email" required />
          </label>
          <label className="text-sm font-semibold">
            Password
            <input
              name="password"
              type="password"
              className="input mt-1"
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              required
              minLength={mode === 'signup' ? 8 : 1}
            />
          </label>
          {mode === 'signup' && <p className="-mt-1 text-xs text-muted">At least 8 characters.</p>}
          {error && (
            <p role="alert" className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-300">
              {error}
            </p>
          )}
          <button className="btn btn-primary mt-1" disabled={busy}>
            {busy ? 'Please wait…' : mode === 'login' ? 'Log in' : 'Create account'}
          </button>
        </form>
        <button className="mt-4 w-full text-center text-sm text-muted hover:text-ink" onClick={() => setMode(mode === 'login' ? 'signup' : 'login')}>
          {mode === 'login' ? "New here? Create an account" : 'Have an account? Log in'}
        </button>
      </div>
    </div>
  )
}
