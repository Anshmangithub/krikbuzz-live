import EmbeddedPostgres from 'embedded-postgres'
import { existsSync } from 'node:fs'
import { connect } from 'node:net'
import pgPkg from 'pg'

const { Client } = pgPkg
const port = 54329
const dir = new URL('../../.pgdata', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')
const resetEncoding = process.argv.includes('--reset-encoding')

const running = await new Promise<boolean>(resolve => {
  const socket = connect(port, '127.0.0.1')
  socket.once('connect', () => (socket.destroy(), resolve(true)))
  socket.once('error', () => resolve(false))
})

let embedded: EmbeddedPostgres | null = null
if (!running) {
  embedded = new EmbeddedPostgres({
    databaseDir: dir,
    user: 'postgres',
    password: 'postgres',
    port,
    persistent: true,
    initdbFlags: ['--encoding=UTF8', '--locale=C']
  })
  if (!existsSync(`${dir}/PG_VERSION`)) await embedded.initialise()
  await embedded.start()
}

const admin = new Client({ connectionString: `postgres://postgres:postgres@localhost:${port}/postgres` })
await admin.connect()
const create = (name: string) =>
  admin.query(`create database ${name} encoding 'UTF8' template template0 lc_collate 'C' lc_ctype 'C'`)

for (const name of ['krikbuzz', 'krikbuzz_test']) {
  const { rows } = await admin.query(
    'select pg_encoding_to_char(encoding) as enc from pg_database where datname = $1',
    [name]
  )
  if (!rows.length) await create(name)
  else if (rows[0].enc !== 'UTF8') {
    if (name === 'krikbuzz_test' || resetEncoding) {
      await admin.query(`drop database ${name} with (force)`)
      await create(name)
      console.log(`recreated ${name} as UTF8`)
    } else {
      console.warn(
        `${name} uses ${rows[0].enc}, which rejects some Unicode (emoji, Indian scripts). Run "npm run db -- --reset-encoding" to recreate it as UTF8 (this empties the dev database).`
      )
    }
  }
}
await admin.end()

if (!embedded) {
  console.log(`postgres already running on ${port}`)
  process.exit(0)
}

console.log(`postgres ready on ${port}`)
const stop = async () => {
  await embedded!.stop()
  process.exit(0)
}
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
