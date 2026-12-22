import { useEffect, useRef, useState, type FormEvent } from 'react'
import { api, ApiError } from '../lib/api'
import { useAuth } from '../lib/auth'
import type { ChatMessage } from '../types'
import { Empty, Section } from './ui'

export function Chat({ matchId, messages }: { matchId: string; messages: ChatMessage[] }) {
  const { user, openDialog } = useAuth()
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [cooldown, setCooldown] = useState(0)
  const list = useRef<HTMLDivElement>(null)
  const stick = useRef(true)

  useEffect(() => {
    const el = list.current
    if (el && stick.current) el.scrollTop = el.scrollHeight
  }, [messages.length])

  useEffect(() => {
    if (cooldown <= 0) return
    const t = setTimeout(() => setCooldown(c => c - 1), 1000)
    return () => clearTimeout(t)
  }, [cooldown])

  const send = async (e: FormEvent) => {
    e.preventDefault()
    if (!user) return openDialog()
    const value = text.trim()
    if (!value) return
    setBusy(true)
    setError('')
    try {
      await api(`/api/matches/${matchId}/chat`, { body: { text: value } })
      setText('')
      stick.current = true
    } catch (err) {
      const apiErr = err as ApiError
      if (apiErr.status === 429) {
        setCooldown(apiErr.body?.retryAfter ?? 5)
        setError('Slow down a little, you can send 5 messages every 10 seconds.')
      } else if (apiErr.status === 422) setError('Message blocked: please keep the chat friendly.')
      else if (apiErr.status === 401) openDialog()
      else setError(apiErr.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Section title="Fan chat" right={<span className="text-xs text-muted">{messages.length ? 'live' : ''}</span>}>
      <div
        ref={list}
        onScroll={e => {
          const el = e.currentTarget
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40
        }}
        className="scroll-thin h-[46vh] overflow-y-auto px-4 py-3 lg:h-[50vh]"
        role="log"
        tabIndex={0}
        aria-live="polite"
        aria-label="Fan chat messages"
      >
        {messages.length === 0 ? (
          <Empty icon="💬" title="Be the first to cheer" hint="Say something about the match." />
        ) : (
          <ul className="space-y-2.5">
            {messages.map(m => (
              <li key={m.id} className={`slide flex ${m.userId === user?.id ? 'justify-end' : ''}`}>
                <div className={`max-w-[85%] rounded-2xl px-3.5 py-2 ${m.userId === user?.id ? 'bg-brand/20' : 'bg-panel2'}`}>
                  <div className="text-xs font-bold text-brand">{m.name}</div>
                  <p className="break-words text-sm">{m.text}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
      <form onSubmit={send} className="border-t border-line p-3">
        {error && (
          <p role="alert" className="mb-2 rounded-lg bg-wicket/10 px-3 py-2 text-sm text-wicket">
            {error}
          </p>
        )}
        <div className="flex gap-2">
          <label className="sr-only" htmlFor="chat-input">Message</label>
          <input
            id="chat-input"
            className="input"
            placeholder={user ? 'Cheer your team…' : 'Log in to chat'}
            value={text}
            onChange={e => setText(e.target.value)}
            maxLength={300}
            autoComplete="off"
            onFocus={() => !user && openDialog()}
          />
          <button className="btn btn-primary" disabled={busy || cooldown > 0 || (!!user && !text.trim())}>
            {cooldown > 0 ? `${cooldown}s` : 'Send'}
          </button>
        </div>
      </form>
    </Section>
  )
}
