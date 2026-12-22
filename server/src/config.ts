try {
  process.loadEnvFile(new URL('../../.env', import.meta.url))
} catch {}

const prod = process.env.NODE_ENV === 'production'

function need(name: string, dev: string): string {
  const v = process.env[name]
  if (v) return v
  if (prod) throw new Error(`${name} is required`)
  return dev
}

export const config = {
  prod,
  port: Number(process.env.PORT ?? 3000),
  databaseUrl: need('DATABASE_URL', 'postgres://postgres:postgres@localhost:54329/krikbuzz'),
  jwtSecret: need('JWT_SECRET', 'dev-secret-change-me'),
  adminEmail: process.env.ADMIN_EMAIL ?? 'admin@krikbuzz.live',
  adminPassword: need('ADMIN_PASSWORD', 'admin12345'),
  ballIntervalMs: Number(process.env.BALL_INTERVAL_MS ?? 3000),
  geminiKey: process.env.GEMINI_API_KEY ?? '',
  geminiModel: process.env.GEMINI_MODEL ?? 'gemini-2.5-flash',
  groqKey: process.env.GROQ_API_KEY ?? '',
  groqModel: process.env.GROQ_MODEL ?? 'openai/gpt-oss-120b',
  groqFastModel: process.env.GROQ_FAST_MODEL ?? 'openai/gpt-oss-20b',
  llmCommentary: (process.env.LLM_COMMENTARY ?? 'notable') as 'all' | 'notable' | 'off',
  redisUrl: process.env.REDIS_URL ?? ''
}
