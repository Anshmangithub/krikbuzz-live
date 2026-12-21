import { buildApp } from './app.js'
import { registerCommentary } from './commentary.js'
import { startCluster } from './cluster.js'
import { config } from './config.js'
import { migrate } from './db.js'
import { seedAdmin } from './auth.js'
import { attachHub } from './hub.js'
import { matches } from './match.js'
import { registerScoring } from './predictions.js'
import { initPush, registerWicketPush } from './push.js'
import { startSimulator } from './simulator.js'
import { registerSummaries } from './summary.js'

await migrate()
await seedAdmin()
await initPush()
await matches.init()

registerScoring()
registerCommentary()
registerSummaries()
registerWicketPush()

const app = await buildApp()
await app.ready()
attachHub(app.server)

let stopSimulator: (() => void) | null = null
await startCluster({
  onLead: () => {
    stopSimulator?.()
    stopSimulator = startSimulator('demo', config.ballIntervalMs)
  },
  onFollow: () => {
    stopSimulator?.()
    stopSimulator = null
  }
})

await app.listen({ port: config.port, host: '0.0.0.0' })
console.log(`listening on ${config.port}`)
