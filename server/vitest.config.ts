import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    env: {
      DATABASE_URL: 'postgres://postgres:postgres@localhost:54329/krikbuzz_test',
      ADMIN_EMAIL: 'admin@test.dev',
      ADMIN_PASSWORD: 'adminpass123',
      GROQ_API_KEY: '',
      GEMINI_API_KEY: '',
      REDIS_URL: ''
    },
    fileParallelism: false,
    testTimeout: 15000
  }
})
