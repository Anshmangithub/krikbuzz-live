import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { api, tokenStore } from './api'
import type { User } from '../types'

interface AuthState {
  user: User | null
  ready: boolean
  dialog: boolean
  openDialog: () => void
  closeDialog: () => void
  login: (email: string, password: string) => Promise<void>
  signup: (name: string, email: string, password: string) => Promise<void>
  logout: () => void
}

const Ctx = createContext<AuthState>(null as never)
export const useAuth = () => useContext(Ctx)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [ready, setReady] = useState(false)
  const [dialog, setDialog] = useState(false)

  useEffect(() => {
    if (!tokenStore.get()) return setReady(true)
    api<{ user: User }>('/api/auth/me')
      .then(r => setUser(r.user))
      .catch(e => {
        if (e.status === 401) tokenStore.clear()
      })
      .finally(() => setReady(true))
  }, [])

  const accept = useCallback((r: { token: string; user: User }) => {
    tokenStore.set(r.token)
    setUser(r.user)
    setDialog(false)
  }, [])

  const value = useMemo<AuthState>(
    () => ({
      user,
      ready,
      dialog,
      openDialog: () => setDialog(true),
      closeDialog: () => setDialog(false),
      login: async (email, password) => accept(await api('/api/auth/login', { body: { email, password } })),
      signup: async (name, email, password) =>
        accept(await api('/api/auth/signup', { body: { name, email, password } })),
      logout: () => {
        tokenStore.clear()
        setUser(null)
      }
    }),
    [user, ready, dialog, accept]
  )
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
