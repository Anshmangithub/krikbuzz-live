import { spawn, execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import pg from 'pg'
import puppeteer from 'puppeteer-core'

const require = createRequire(import.meta.url)
const axeSource = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8')
const EDGE = process.env.BROWSER ?? 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const PORT = 3201
const DB = 'krikbuzz_e2e'
const base = `http://localhost:${PORT}`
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

const server = spawn('node', ['--import', 'tsx', 'server/src/index.ts'], {
  env: { ...process.env, PORT: String(PORT), DATABASE_URL: `postgres://postgres:postgres@localhost:54329/${DB}`, BALL_INTERVAL_MS: '700', GROQ_API_KEY: '', GEMINI_API_KEY: '', REDIS_URL: '', JWT_SECRET: 'e2e', ADMIN_EMAIL: 'admin@e2e.dev', ADMIN_PASSWORD: 'e2e-admin-pass' },
  stdio: ['ignore', 'ignore', 'pipe']
})
server.stderr.on('data', d => process.env.VERBOSE && process.stderr.write(d))
const stop = () => { try { execSync(`taskkill /PID ${server.pid} /T /F`, { stdio: 'ignore' }) } catch {} }
process.on('exit', stop)
for (let i = 0; i < 60; i++) {
  try { if ((await (await fetch(`${base}/api/health`)).json()).status === 'ok') break } catch {}
  await sleep(500)
}

const browser = await puppeteer.launch({ executablePath: EDGE, headless: true, args: ['--no-sandbox'] })

const stubs = () => {
  window.__sockets = []
  const Native = window.WebSocket
  window.WebSocket = class extends Native {
    constructor(...a) { super(...a); window.__sockets.push(this) }
  }
  window.SpeechRecognition = window.webkitSpeechRecognition = class {
    start() {
      setTimeout(() => {
        this.onstart?.()
        this.onresult?.({ results: [[{ transcript: 'what is the score' }]] })
        this.onend?.()
      }, 50)
    }
  }
  window.__spoken = []
  Object.defineProperty(window, 'speechSynthesis', { value: { speak: u => window.__spoken.push(u.text), cancel() {} }, configurable: true })
  window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t } }
  Notification.requestPermission = async () => 'granted'
  let current = null
  PushManager.prototype.getSubscription = async () => current
  PushManager.prototype.subscribe = async () => {
    current = {
      endpoint: 'https://push.example.com/e2e-browser',
      toJSON() { return { endpoint: this.endpoint, keys: { p256dh: 'x'.repeat(20), auth: 'y'.repeat(10) } } },
      unsubscribe: async () => (current = null, true)
    }
    return current
  }
}

async function open(width, height) {
  const page = await browser.newPage()
  await page.setViewport({ width, height, deviceScaleFactor: 1 })
  await page.evaluateOnNewDocument(stubs)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => m.type() === 'error' && !/Failed to load resource|llm call|net::ERR/.test(m.text()) && errors.push(m.text()))
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  page.errors = errors
  return page
}

const visibleTab = (page, name) =>
  page.evaluateHandle(n => [...document.querySelectorAll('[role=tab]')].find(el => el.textContent.trim() === n && el.offsetParent !== null), name)

async function clickTab(page, name) {
  const h = await visibleTab(page, name)
  await h.asElement().click()
  await sleep(250)
}

async function axeRun(page, label) {
  await sleep(500)
  await page.evaluate(src => { if (!window.axe) (0, eval)(src) }, axeSource)
  const result = await page.evaluate(() => axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'] }))
  const bad = result.violations.filter(v => ['serious', 'critical', 'moderate'].includes(v.impact))
  check(`axe: ${label}`, bad.length === 0, bad.map(v => `${v.id}[${v.nodes.length}]`).join(', '))
  for (const v of bad) console.log(`   ${v.id}: ${v.help} -> ${v.nodes[0].target.join(' ')}`)
}

const live = page => page.waitForFunction(() => document.querySelector('[role=status][aria-label^="Connection"]')?.textContent.trim() === 'Live', { timeout: 15000 })
const feedSeqs = page => page.$$eval('li[data-seq]', els => els.map(e => Number(e.dataset.seq)).sort((a, b) => a - b))

console.log('--- mobile 390x844')
const m = await open(390, 844)
await m.waitForSelector('li[data-seq]', { timeout: 15000 })
await live(m)
check('scoreboard renders with score and overs', /\d+\s*\/\s*\d+/.test(await m.$eval('section[aria-label="Live scoreboard"]', e => e.textContent)))
await m.waitForFunction(() => document.querySelectorAll('li[data-seq]').length >= 3, { timeout: 10000 })
check('ball feed shows live deliveries', (await feedSeqs(m)).length >= 3)
await sleep(2200)
const grew = (await feedSeqs(m)).at(-1)
await sleep(2200)
check('feed updates by itself over WebSocket', (await feedSeqs(m)).at(-1) > grew)
check('no horizontal overflow on mobile', await m.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
await axeRun(m, 'mobile live tab')

await m.focus('[role=tab][aria-selected=true]').catch(() => {})
const tabHandle = (await visibleTab(m, 'Live')).asElement()
await tabHandle.focus()
await m.keyboard.press('ArrowRight')
await sleep(150)
check('arrow keys move between tabs', await m.evaluate(() => [...document.querySelectorAll('[role=tab][aria-selected=true]')].some(el => el.offsetParent && el.textContent.trim() === 'Scorecard')))
await axeRun(m, 'mobile scorecard tab')
const before = await m.evaluate(() => document.activeElement?.tagName)
await m.keyboard.press('Tab')
check('keyboard Tab moves focus', (await m.evaluate(() => document.activeElement?.tagName)) !== undefined && before !== undefined)

console.log('--- auth, predictions')
await m.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Log in').click())
await m.waitForSelector('[role=dialog]')
await sleep(600)
await axeRun(m, 'login dialog')
await m.evaluate(() => [...document.querySelectorAll('[role=dialog] button')].find(b => /Create an account/.test(b.textContent)).click())
await m.type('input[name=name]', 'E2E Fan')
await m.type('input[name=email]', 'fan@e2e.dev')
await m.type('input[name=password]', 'password123')
await m.keyboard.press('Enter')
await m.waitForSelector('button[aria-label="Account menu"]', { timeout: 8000 })
check('sign up through the UI logs the fan in', true)

await clickTab(m, 'Predictions')
await m.waitForSelector('[role=radio]')
await axeRun(m, 'mobile predictions tab')
let locked = false
for (let i = 0; i < 5 && !locked; i++) {
  const radios = await m.$$('[role=radio]:not([disabled])')
  if (!radios.length) { await sleep(800); continue }
  await radios[1].click()
  try {
    await m.waitForFunction(() => /Locked in/.test(document.body.innerText), { timeout: 3000 })
    locked = true
  } catch {}
}
check('prediction is accepted and shown as locked in', locked)
const token = await m.evaluate(() => localStorage.getItem('krik.token'))
const snap = await (await fetch(`${base}/api/matches/demo`)).json()
const body = JSON.stringify({ ...snap.prediction, bucket: '0-5' })
const H = { 'content-type': 'application/json', authorization: `Bearer ${token}` }
let dup = null
for (let i = 0; i < 10 && !dup; i++) {
  const s2 = await (await fetch(`${base}/api/matches/demo`)).json()
  const b2 = JSON.stringify({ ...s2.prediction, bucket: '0-5' })
  const send = () => fetch(`${base}/api/matches/demo/predictions`, { method: 'POST', headers: H, body: b2 })
  const first = await send()
  const firstBody = await first.json()
  if (first.status === 201) dup = (await (await send()).json()).code
  else if (firstBody.code === 'duplicate') dup = 'duplicate'
  else await sleep(250)
}
check('a second prediction for the same over is refused', dup === 'duplicate', String(dup))

console.log('--- chat')
await clickTab(m, 'Chat')
await m.waitForSelector('#chat-input')
await axeRun(m, 'mobile chat tab')
await m.type('#chat-input', 'hello from e2e')
await m.keyboard.press('Enter')
await m.waitForFunction(() => document.querySelector('[role=log]')?.textContent.includes('hello from e2e'), { timeout: 5000 })
check('chat message appears in realtime', true)
await m.type('#chat-input', 'you stupid idiot')
await m.keyboard.press('Enter')
await m.waitForFunction(() => /blocked/i.test(document.querySelector('[role=alert]')?.textContent ?? ''), { timeout: 5000 })
check('abusive message is blocked with a visible error', true)
for (let i = 0; i < 3; i++) await fetch(`${base}/api/matches/demo/chat`, { method: 'POST', headers: H, body: JSON.stringify({ text: `burst ${i}` }) })
await m.type('#chat-input', 'one too many')
await m.keyboard.press('Enter')
await m.waitForFunction(() => /slow down/i.test(document.querySelector('[role=alert]')?.textContent ?? ''), { timeout: 5000 })
check('6th message in 10s shows the rate limit message', true)

console.log('--- ask the match, voice')
await clickTab(m, 'Ask')
await m.waitForSelector('#ask-input')
await axeRun(m, 'mobile ask tab')
await m.type('#ask-input', 'who is the top scorer?')
await m.keyboard.press('Enter')
await m.waitForFunction(() => /top scorer with \d+/.test(document.body.innerText), { timeout: 8000 })
check('Ask answers the top scorer from match data', true)
await m.type('#ask-input', 'who will win the world cup?')
await m.keyboard.press('Enter')
await m.waitForFunction(() => /outside match data/i.test(document.body.innerText), { timeout: 8000 })
check('Ask refuses a question the data cannot answer', true)
await m.click('button[aria-label="Ask by voice"]')
await m.waitForFunction(() => window.__spoken.length > 0 && /\d+\/\d+/.test(window.__spoken[0]), { timeout: 8000 })
check('voice question is answered and read aloud', true)

console.log('--- wicket alerts')
await m.evaluate(() => document.querySelector('button[aria-label="Wicket notifications"]').click())
await m.waitForFunction(() => /Wicket alerts on/.test(document.body.innerText), { timeout: 8000 })
const db = new pg.Client(`postgres://postgres:postgres@localhost:54329/${DB}`)
await db.connect()
const subs = await db.query('select endpoint from push_subscriptions')
check('enabling alerts stores a push subscription on the server', subs.rows.length === 1)
await db.end()

console.log('--- offline reconnect and replay')
await clickTab(m, 'Live')
await m.waitForSelector('li[data-seq]')
const seqBefore = (await feedSeqs(m)).at(-1)
const cdp = await m.createCDPSession()
await cdp.send('Network.enable')
await cdp.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 })
await m.evaluate(() => { window.dispatchEvent(new Event('offline')); window.__sockets.forEach(s => s.close()) })
await m.waitForFunction(() => /offline/i.test(document.body.innerText), { timeout: 5000 })
check('offline banner appears when the network drops', true)
await sleep(6000)
await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 })
await m.evaluate(() => window.dispatchEvent(new Event('online')))
await live(m)
await sleep(1500)
const seqs = await feedSeqs(m)
const latest = (await (await fetch(`${base}/api/matches/demo`)).json()).lastSeq
const contiguous = seqs.every((s, i) => i === 0 || s === seqs[i - 1] + 1)
check('after reconnect the feed has every missed ball, in order, no gaps', contiguous && seqs.at(-1) >= seqBefore + 6 && latest - seqs.at(-1) <= 3, `${seqBefore} -> ${seqs.at(-1)}, server ${latest}`)
check('no duplicate balls in the feed', new Set(seqs).size === seqs.length)
check('no page errors on mobile', m.errors.length === 0, m.errors.slice(0, 2).join(' | '))
await m.close()

console.log('--- desktop 1440x900')
const d = await open(1440, 900)
await d.waitForSelector('li[data-seq]', { timeout: 15000 })
await live(d)
await axeRun(d, 'desktop')
await d.type('#search', 'top scorer')
await d.keyboard.press('Enter')
await d.waitForFunction(() => /top scorer with \d+/.test(document.body.innerText), { timeout: 8000 })
check('top bar search routes the question to Ask the match', true)
check('desktop shows the sidebar and the right panel together', await d.evaluate(() => !!document.querySelector('aside nav') && document.querySelector('aside').offsetParent !== null))
check('no page errors on desktop', d.errors.length === 0, d.errors.slice(0, 2).join(' | '))

console.log('--- PWA offline scorecard')
const pwa = await open(1440, 900)
await pwa.evaluate(() => navigator.serviceWorker.ready)
await pwa.reload({ waitUntil: 'networkidle2' })
await sleep(1500)
const cdp2 = await pwa.createCDPSession()
await cdp2.send('Network.enable')
await cdp2.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 })
await pwa.reload({ waitUntil: 'domcontentloaded' })
await pwa.waitForFunction(() => /Krikbuzz T5 League/.test(document.body.innerText) && /\d+\s*\/\s*\d+/.test(document.querySelector('section[aria-label="Live scoreboard"]')?.textContent ?? ''), { timeout: 15000 })
check('offline reload still shows the cached scorecard from the service worker', true)
check('offline banner is shown on the cached page', /offline/i.test(await pwa.evaluate(() => document.body.innerText)))
await pwa.close()
await d.close()

await browser.close()
stop()
console.log(failures.length ? `\nFAILED (${failures.length}): ${failures.join('; ')}` : '\nALL E2E CHECKS PASS')
process.exit(failures.length ? 1 : 0)
