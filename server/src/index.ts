import { buildApp } from './app.js'
import { config } from './config.js'
import { migrate } from './db.js'
import { seedAdmin } from './auth.js'
import { matches } from './match.js'
import { startSimulator } from './simulator.js'

await migrate()
await seedAdmin()
await matches.init()
startSimulator('demo', config.ballIntervalMs)
const app = await buildApp()
await app.listen({ port: config.port, host: '0.0.0.0' })
console.log(`listening on ${config.port}`)
