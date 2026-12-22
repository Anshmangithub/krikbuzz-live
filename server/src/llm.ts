import { config } from './config.js'

export interface CompleteOptions {
  system: string
  prompt: string
  json?: boolean
  maxTokens?: number
  temperature?: number
  timeoutMs?: number
  model?: string
  reserve?: number
}

interface ModelState {
  blockedUntil: number
  remaining: number | null
}

const states = new Map<string, ModelState>()

function state(model: string) {
  let s = states.get(model)
  if (!s) states.set(model, (s = { blockedUntil: 0, remaining: null }))
  return s
}

export function llmEnabled() {
  return !!(config.groqKey || config.geminiKey)
}

export function budgetLeft(model: string) {
  return state(model).remaining
}

function retryAfterMs(res: Response) {
  const seconds = Number(res.headers.get('retry-after'))
  return Math.min(6 * 3600_000, Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : 60_000)
}

async function gemini(o: CompleteOptions, signal: AbortSignal) {
  const model = config.geminiModel
  const st = state(`gemini:${model}`)
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    signal,
    headers: { 'content-type': 'application/json', 'x-goog-api-key': config.geminiKey },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: o.system }] },
      contents: [{ role: 'user', parts: [{ text: o.prompt }] }],
      generationConfig: {
        temperature: o.temperature ?? 0,
        maxOutputTokens: o.maxTokens ?? 200,
        ...(o.json ? { responseMimeType: 'application/json' } : {}),
        thinkingConfig: { thinkingBudget: 0 }
      }
    })
  })
  if (res.status === 429) st.blockedUntil = Date.now() + retryAfterMs(res)
  if (!res.ok) throw new Error(`gemini ${res.status}`)
  const data: any = await res.json()
  return (data.candidates?.[0]?.content?.parts ?? []).map((p: any) => p.text ?? '').join('') as string
}

async function groq(o: CompleteOptions, signal: AbortSignal) {
  const model = o.model ?? config.groqModel
  const st = state(model)
  const reasoning = model.includes('gpt-oss')
  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    signal,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${config.groqKey}` },
    body: JSON.stringify({
      model,
      temperature: o.temperature ?? 0,
      max_tokens: (o.maxTokens ?? 200) + (reasoning ? 600 : 0),
      ...(reasoning ? { reasoning_effort: 'low', include_reasoning: false } : {}),
      ...(o.json ? { response_format: { type: 'json_object' } } : {}),
      messages: [
        { role: 'system', content: o.system },
        { role: 'user', content: o.prompt }
      ]
    })
  })
  const left = Number(res.headers.get('x-ratelimit-remaining-requests'))
  if (res.headers.has('x-ratelimit-remaining-requests') && Number.isFinite(left)) st.remaining = left
  if (res.status === 429) {
    st.blockedUntil = Date.now() + retryAfterMs(res)
    st.remaining = 0
  }
  if (!res.ok) throw new Error(`groq ${model} ${res.status}`)
  const data: any = await res.json()
  return (data.choices?.[0]?.message?.content ?? '') as string
}

export async function complete(o: CompleteOptions): Promise<string | null> {
  const runs: { id: string; fn: (o: CompleteOptions, s: AbortSignal) => Promise<string> }[] = []
  if (config.groqKey) runs.push({ id: o.model ?? config.groqModel, fn: groq })
  if (config.geminiKey) runs.push({ id: `gemini:${config.geminiModel}`, fn: gemini })

  for (const run of runs) {
    const st = state(run.id)
    if (Date.now() < st.blockedUntil) continue
    if (st.remaining !== null && st.remaining <= (o.reserve ?? 0)) continue
    const ctl = new AbortController()
    const timer = setTimeout(() => ctl.abort(), o.timeoutMs ?? 5000)
    try {
      const text = (await run.fn(o, ctl.signal)).trim()
      if (text) return text
    } catch (err: any) {
      if (err?.name === 'AbortError') st.blockedUntil = Date.now() + 3000
      else if (Date.now() >= st.blockedUntil) st.blockedUntil = Date.now() + 5000
      console.error('llm call failed:', err?.name === 'AbortError' ? `${run.id} timeout` : err?.message)
    } finally {
      clearTimeout(timer)
    }
  }
  return null
}

export function parseJson<T>(text: string | null): T | null {
  if (!text) return null
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end < start) return null
  try {
    return JSON.parse(text.slice(start, end + 1)) as T
  } catch {
    return null
  }
}

const WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10
}

export function numbersIn(text: string): string[] {
  return text.match(/\d+(?:\.\d+)?/g) ?? []
}

export function isGrounded(answer: string, facts: string, extra = ''): boolean {
  const allowed = new Set([...numbersIn(facts), ...numbersIn(extra)])
  const factWords = facts.toLowerCase()
  for (const n of numbersIn(answer)) {
    if (!allowed.has(n) && !allowed.has(String(Number(n)))) return false
  }
  for (const w of answer.toLowerCase().match(/\b(?:one|two|three|four|five|six|seven|eight|nine|ten)\b/g) ?? []) {
    const value = String(WORDS[w])
    const inFacts = allowed.has(value) || new RegExp(`\\b${w}\\b`).test(factWords)
    if (!inFacts) return false
  }
  return true
}

export function groundedNames(answer: string, names: string[]): boolean {
  const known = new Set(names.map(n => n.toLowerCase()))
  const found = answer.match(/\b[A-Z]\.\s?[A-Z][a-z]+\b/g) ?? []
  return found.every(n => known.has(n.toLowerCase().replace(/\.\s/, '. ')))
}
