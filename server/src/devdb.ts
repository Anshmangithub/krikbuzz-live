import EmbeddedPostgres from 'embedded-postgres'
import { existsSync } from 'node:fs'
import { connect } from 'node:net'

const port = 54329
const dir = new URL('../../.pgdata', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')

const running = await new Promise<boolean>(resolve => {
  const socket = connect(port, '127.0.0.1')
  socket.once('connect', () => (socket.destroy(), resolve(true)))
  socket.once('error', () => resolve(false))
})

if (running) {
  console.log(`postgres already running on ${port}`)
  process.exit(0)
}

const pg = new EmbeddedPostgres({
  databaseDir: dir,
  user: 'postgres',
  password: 'postgres',
  port,
  persistent: true
})

if (!existsSync(`${dir}/PG_VERSION`)) await pg.initialise()
await pg.start()
try {
  await pg.createDatabase('krikbuzz')
  await pg.createDatabase('krikbuzz_test')
} catch {}
console.log(`postgres ready on ${port}`)

const stop = async () => {
  await pg.stop()
  process.exit(0)
}
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
