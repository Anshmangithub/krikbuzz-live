import EmbeddedPostgres from 'embedded-postgres'
import { existsSync } from 'node:fs'

const dir = new URL('../../.pgdata', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')
const pg = new EmbeddedPostgres({
  databaseDir: dir,
  user: 'postgres',
  password: 'postgres',
  port: 54329,
  persistent: true
})

if (!existsSync(`${dir}/PG_VERSION`)) await pg.initialise()
await pg.start()
try {
  await pg.createDatabase('krikbuzz')
  await pg.createDatabase('krikbuzz_test')
} catch {}
console.log('postgres ready on 54329')

const stop = async () => {
  await pg.stop()
  process.exit(0)
}
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
