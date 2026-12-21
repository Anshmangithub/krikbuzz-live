import { buildApp } from './app.js'
import { config } from './config.js'
import { migrate } from './db.js'
import { seedAdmin } from './auth.js'

await migrate()
await seedAdmin()
const app = await buildApp()
await app.listen({ port: config.port, host: '0.0.0.0' })
console.log(`listening on ${config.port}`)
