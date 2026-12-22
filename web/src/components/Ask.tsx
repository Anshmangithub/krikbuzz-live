import { useEffect, useRef, useState, type FormEvent } from 'react'
import { api, ApiError } from '../lib/api'
import { Empty, Section } from './ui'

interface Entry {
  id: number
  question: string
  answer?: string
  source?: string
  error?: string
}

const SUGGESTIONS = ['Who is the top scorer?', "What's the score?", 'Who is the best bowler?', 'How many sixes so far?', 'Which wickets have fallen?']

const Recognition: any = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition

export function Ask({ matchId, seed }: { matchId: string; seed: { text: string; n: number } }) {
  const [text, setText] = useState('')
  const [entries, setEntries] = useState<Entry[]>([])
  const [busy, setBusy] = useState(false)
  const [listening, setListening] = useState(false)
  const counter = useRef(0)

  const speak = (answer: string) => {
    if (!('speechSynthesis' in window)) return
    window.speechSynthesis.cancel()
    window.speechSynthesis.speak(new SpeechSynthesisUtterance(answer))
  }

  const submit = async (question: string, spoken = false) => {
    const q = question.trim()
    if (!q || busy) return
    const id = ++counter.current
    setEntries(e => [{ id, question: q }, ...e])
    setText('')
    setBusy(true)
    try {
      const r = await api<{ answer: string; source: string }>(`/api/matches/${matchId}/ask`, { body: { question: q } })
      setEntries(e => e.map(x => (x.id === id ? { ...x, answer: r.answer, source: r.source } : x)))
      if (spoken) speak(r.answer)
    } catch (err) {
      const message = (err as ApiError).status === 429 ? 'Too many questions, try again in a minute.' : (err as ApiError).message
      setEntries(e => e.map(x => (x.id === id ? { ...x, error: message } : x)))
    } finally {
      setBusy(false)
    }
  }

  const listen = () => {
    if (!Recognition) return
    const rec = new Recognition()
    rec.lang = 'en-IN'
    rec.interimResults = false
    rec.onstart = () => setListening(true)
    rec.onend = () => setListening(false)
    rec.onerror = () => setListening(false)
    rec.onresult = (ev: any) => submit(ev.results[0][0].transcript, true)
    rec.start()
  }

  useEffect(() => {
    if (seed.n > 0) submit(seed.text)
  }, [seed.n])

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    submit(text)
  }

  return (
    <Section title="Ask the match" right={<span className="text-xs text-muted">answers from match data only</span>}>
      <form onSubmit={onSubmit} className="p-3">
        <div className="flex gap-2">
          <label className="sr-only" htmlFor="ask-input">Your question</label>
          <input
            id="ask-input"
            className="input"
            placeholder="e.g. Who is the top scorer?"
            value={text}
            onChange={e => setText(e.target.value)}
            maxLength={300}
            autoComplete="off"
          />
          {Recognition && (
            <button
              type="button"
              className={`btn btn-ghost !px-3 ${listening ? '!border-red-400 !text-wicket' : ''}`}
              onClick={listen}
              aria-label={listening ? 'Listening' : 'Ask by voice'}
              aria-pressed={listening}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <rect x="9" y="2" width="6" height="12" rx="3" />
                <path d="M5 11a7 7 0 0 0 14 0M12 18v4" />
              </svg>
            </button>
          )}
          <button className="btn btn-primary" disabled={busy || !text.trim()}>
            Ask
          </button>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {SUGGESTIONS.map(s => (
            <button key={s} type="button" className="rounded-full border border-line bg-panel2 px-3 py-1 text-xs font-semibold text-muted hover:text-ink" onClick={() => submit(s)} disabled={busy}>
              {s}
            </button>
          ))}
        </div>
      </form>
      <div className="scroll-thin max-h-[48vh] space-y-3 overflow-y-auto border-t border-line p-3" aria-live="polite" tabIndex={0} role="region" aria-label="Answers">
        {entries.length === 0 ? (
          <Empty icon="🎙️" title="Ask anything about this match" hint="Scores, top scorer, wickets, boundaries, the chase. Answers never go beyond the recorded data." />
        ) : (
          entries.map(en => (
            <article key={en.id} className="slide space-y-2">
              <p className="ml-auto w-fit max-w-[85%] rounded-2xl bg-brand/20 px-3.5 py-2 text-sm">{en.question}</p>
              <div className="max-w-[92%] rounded-2xl bg-panel2 px-3.5 py-2.5 text-sm">
                {en.error ? (
                  <span className="text-wicket">{en.error}</span>
                ) : en.answer ? (
                  <>
                    {en.answer}
                    <span className="mt-1.5 block text-[11px] uppercase tracking-wider text-muted">
                      {en.source === 'refusal' ? 'outside match data' : en.source === 'llm' ? 'AI answer, checked against match data' : 'from match data'}
                    </span>
                  </>
                ) : (
                  <span className="text-muted">Checking the scorecard…</span>
                )}
              </div>
            </article>
          ))
        )}
      </div>
    </Section>
  )
}
