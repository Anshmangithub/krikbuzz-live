import WebSocket from 'ws'

const base = process.argv[2] ?? 'ws://localhost:3000'
const clients = Number(process.argv[3] ?? 50)
const seconds = Number(process.argv[4] ?? 30)

const first = new Map()
const last = new Map()
const lag = []
const states = []

function connect(id, since) {
  const url = `${base}/ws?matchId=demo${since === undefined ? '' : `&since=${since}`}`
  const state = states[id] ?? (states[id] = { seqs: [], ws: null })
  const ws = new WebSocket(url)
  state.ws = ws
  let replaying = since !== undefined
  ws.on('message', raw => {
    const m = JSON.parse(raw.toString())
    if (m.type === 'ready') replaying = false
    if (m.type !== 'ball') return
    const now = Date.now()
    state.seqs.push(m.seq)
    if (replaying) return
    if (!first.has(m.seq)) first.set(m.seq, now)
    last.set(m.seq, Math.max(last.get(m.seq) ?? 0, now))
    lag.push(now - new Date(m.createdAt).getTime())
  })
  return new Promise(resolve => ws.on('open', resolve))
}

await Promise.all(Array.from({ length: clients }, (_, i) => connect(i)))
console.log(`${clients} clients connected to ${base}, running ${seconds}s`)

const half = Math.floor(clients / 2)
await new Promise(r => setTimeout(r, (seconds / 3) * 1000))
const dropped = []
for (let i = 0; i < half; i++) {
  dropped.push(states[i].seqs.at(-1))
  states[i].ws.terminate()
}
console.log(`dropped ${half} clients, reconnecting after ${Math.round(seconds / 3)}s`)
await new Promise(r => setTimeout(r, (seconds / 3) * 1000))
await Promise.all(Array.from({ length: half }, (_, i) => connect(i, dropped[i] ?? 0)))
await new Promise(r => setTimeout(r, (seconds / 3) * 1000))

let gaps = 0
let disorder = 0
let dupes = 0
for (const s of states) {
  for (let i = 1; i < s.seqs.length; i++) {
    if (s.seqs[i] === s.seqs[i - 1]) dupes++
    else if (s.seqs[i] < s.seqs[i - 1]) disorder++
    else if (s.seqs[i] !== s.seqs[i - 1] + 1) gaps++
  }
}
const spreads = [...first.keys()].map(k => last.get(k) - first.get(k))
const sorted = [...lag].sort((a, b) => a - b)
const q = p => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] ?? 0
console.log(`balls seen: ${first.size}`)
console.log(`fan-out spread per ball (first to last client): max ${Math.max(...spreads)} ms`)
console.log(`server-to-client lag: p50 ${q(0.5)} ms, p95 ${q(0.95)} ms, max ${q(1)} ms (needs synced clocks)`)
console.log(`gaps ${gaps}, out-of-order ${disorder}, duplicates ${dupes}`)
const ok = gaps === 0 && disorder === 0 && Math.max(...spreads) < 1000
console.log(ok ? 'PASS' : 'FAIL')
states.forEach(s => s.ws.close())
process.exit(ok ? 0 : 1)
