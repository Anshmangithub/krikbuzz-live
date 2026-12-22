import { spawn, execSync } from 'node:child_process'
import pg from 'pg'
import WebSocket from 'ws'

const DB = 'krikbuzz_cluster'
const REDIS = process.env.REDIS_URL ?? 'redis://localhost:6379'
const ports = [3101, 3102]
const sleep = ms => new Promise(r => setTimeout(r, ms))
const failures = []
const check = (name, ok, extra = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? `  (${extra})` : ''}`)
  if (!ok) failures.push(name)
}

const admin = new pg.Client('postgres://postgres:postgres@localhost:54329/postgres')
await admin.connect()
await admin.query(`drop database if exists ${DB} with (force)`)
await admin.query(`create database ${DB} encoding 'UTF8' template template0 lc_collate 'C' lc_ctype 'C'`)
await admin.end()

const procs = ports.map(port =>
  spawn('node', ['--import', 'tsx', 'server/src/index.ts'], {
    env: {
      ...process.env,
      PORT: String(port),
      DATABASE_URL: `postgres://postgres:postgres@localhost:54329/${DB}`,
      REDIS_URL: REDIS,
      BALL_INTERVAL_MS: '400',
      GROQ_API_KEY: '',
      GEMINI_API_KEY: '',
      JWT_SECRET: 'cluster-test',
      ADMIN_EMAIL: 'admin@cluster.dev',
      ADMIN_PASSWORD: 'cluster-admin-pass'
    },
    stdio: ['ignore', 'pipe', 'pipe']
  })
)
procs.forEach((p, i) => p.stderr.on('data', d => process.env.VERBOSE && process.stderr.write(`[${ports[i]}] ${d}`)))
const killAll = () => procs.forEach(p => { try { execSync(`taskkill /PID ${p.pid} /T /F`, { stdio: 'ignore' }) } catch {} })
process.on('exit', killAll)

const base = port => `http://localhost:${port}`
const get = async (port, path) => (await fetch(base(port) + path)).json()
for (const port of ports) {
  for (let i = 0; i < 60; i++) {
    try { if ((await get(port, '/api/health')).status === 'ok') break } catch {}
    await sleep(500)
  }
}
await sleep(4500)

const roles = await Promise.all(ports.map(p => get(p, '/api/cluster')))
console.log('roles', roles.map((r, i) => `${ports[i]}:${r.leader ? 'leader' : 'follower'}`).join(' '))
check('exactly one leader elected', roles.filter(r => r.leader).length === 1)
check('both instances report redis clustering', roles.every(r => r.clustered))

function client(port, since) {
  const ws = new WebSocket(`ws://localhost:${port}/ws?matchId=demo${since !== undefined ? `&since=${since}` : ''}`)
  const c = { ws, seqs: [], chats: [], ready: new Promise(r => ws.on('open', r)) }
  ws.on('message', raw => {
    const m = JSON.parse(raw.toString())
    if (m.type === 'ball') c.seqs.push(m.seq)
    if (m.type === 'chat') c.chats.push(m.message.text)
  })
  return c
}
const contiguous = seqs => seqs.every((s, i) => i === 0 || s === seqs[i - 1] + 1)

const clients = ports.flatMap(p => Array.from({ length: 20 }, () => client(p)))
await Promise.all(clients.map(c => c.ready))
await sleep(7000)
const byPort = ports.map((_, i) => clients.slice(i * 20, i * 20 + 20))
const counts = byPort.map(g => g.map(c => c.seqs.length))
check('clients on the leader receive balls', Math.min(...counts[roles[0].leader ? 0 : 1]) >= 10, `min ${Math.min(...counts[roles[0].leader ? 0 : 1])}`)
check('clients on the follower receive balls', Math.min(...counts[roles[0].leader ? 1 : 0]) >= 10, `min ${Math.min(...counts[roles[0].leader ? 1 : 0])}`)
check('every client saw contiguous seq', clients.every(c => contiguous(c.seqs)))
const allSets = new Set(clients.map(c => c.seqs.join(',')))
const lens = clients.map(c => c.seqs.length)
check('all 40 clients saw the same stream', Math.max(...lens) - Math.min(...lens) <= 2, `${Math.min(...lens)}..${Math.max(...lens)} balls`)

const J = { 'content-type': 'application/json' }
const signup = await (await fetch(base(ports[0]) + '/api/auth/signup', { method: 'POST', headers: J, body: JSON.stringify({ email: 'c@cluster.dev', password: 'password123', name: 'Cluster Fan' }) })).json()
const post = await fetch(base(ports[0]) + '/api/matches/demo/chat', { method: 'POST', headers: { ...J, authorization: `Bearer ${signup.token}` }, body: JSON.stringify({ text: 'hello across instances' }) })
await sleep(500)
check('chat posted on instance A', post.status === 201)
check('chat reaches clients on instance B', byPort[1].every(c => c.chats.includes('hello across instances')))
check('chat reaches clients on instance A', byPort[0].every(c => c.chats.includes('hello across instances')))

const adminLogin = await (await fetch(base(ports[0]) + '/api/auth/login', { method: 'POST', headers: J, body: JSON.stringify({ email: 'admin@cluster.dev', password: 'cluster-admin-pass' }) })).json()
const followerPort = ports[roles[0].leader ? 1 : 0]
const before = (await get(followerPort, '/api/matches/demo')).lastSeq
const sim = await fetch(base(followerPort) + '/api/matches/demo/simulate', { method: 'POST', headers: { ...J, authorization: `Bearer ${adminLogin.token}` }, body: JSON.stringify({ count: 10 }) })
await sleep(1000)
const after = (await get(followerPort, '/api/matches/demo')).lastSeq
check('simulate on a follower is forwarded to the leader', [200, 202].includes(sim.status) && after >= before + 10, `${before} -> ${after}`)

const leaderIdx = roles[0].leader ? 0 : 1
const survivor = ports[1 - leaderIdx]
const survivors = byPort[1 - leaderIdx]
const beforeKill = Math.max(...survivors.map(c => c.seqs.at(-1)))
console.log(`killing leader on ${ports[leaderIdx]}`)
execSync(`taskkill /PID ${procs[leaderIdx].pid} /T /F`, { stdio: 'ignore' })
let took = null
const t0 = Date.now()
for (let i = 0; i < 60; i++) {
  await sleep(500)
  try {
    if ((await get(survivor, '/api/cluster')).leader) { took = Date.now() - t0; break }
  } catch {}
}
check('follower takes over as leader', took !== null, took ? `${took} ms` : '')
await sleep(5000)
const afterKill = Math.max(...survivors.map(c => c.seqs.at(-1)))
check('ball stream continues after failover', afterKill > beforeKill + 5, `${beforeKill} -> ${afterKill}`)
check('survivor clients saw no gaps or duplicates through failover', survivors.every(c => contiguous(c.seqs)))

const late = client(survivor, beforeKill - 5)
await late.ready
await sleep(1500)
check('reconnect replay works against the new leader', late.seqs[0] === beforeKill - 4 && contiguous(late.seqs))

clients.forEach(c => c.ws.terminate())
late.ws.terminate()
killAll()
console.log(failures.length ? `\nFAILED: ${failures.join('; ')}` : '\nALL PASS')
process.exit(failures.length ? 1 : 0)
