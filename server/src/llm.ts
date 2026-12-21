import { config } from './config.js'

export interface CompleteOptions {
  system: string
  prompt: string
  json?: boolean
  maxTokens?: number
  temperature?: number
  timeoutMs?: number
}

let breakerUntil = 0

export function llmEnabled() {
  return !!(config.groqKey || config.geminiKey)
}

async function gemini(o: CompleteOptions, signal: AbortSignal) {
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${config.geminiModel}:generateContent`,
    {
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
    }
  )
  if (!res.ok) throw Object.assign(new Error(`gemini ${res.status}`), { status: res.status })
  const data: any = await res.json()
  return (data.candidates?.[0]?.content?.parts ?? []).map((p: any) => p.text ?? '').join('') as string
}

async function groq(o: CompleteOptions, signal: AbortSignal) {
  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    signal,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${config.groqKey}` },
    body: JSON.stringify({
      model: config.groqModel,
      temperature: o.temperature ?? 0,
      max_tokens: o.maxTokens ?? 200,
      ...(o.json ? { response_format: { type: 'json_object' } } : {}),
      messages: [
        { role: 'system', content: o.system },
        { role: 'user', content: o.prompt }
      ]
    })
  })
  if (!res.ok) throw Object.assign(new Error(`groq ${res.status}`), { status: res.status })
  const data: any = await res.json()
  return (data.choices?.[0]?.message?.content ?? '') as string
}

export async function complete(o: CompleteOptions): Promise<string | null> {
  if (!llmEnabled() || Date.now() < breakerUntil) return null
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), o.timeoutMs ?? 4000)
  try {
    const text = config.groqKey ? await groq(o, ctl.signal) : await gemini(o, ctl.signal)
    return text.trim() || null
  } catch (err: any) {
    breakerUntil = Date.now() + (err?.status === 429 ? 30000 : 5000)
    return null
  } finally {
    clearTimeout(timer)
  }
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
