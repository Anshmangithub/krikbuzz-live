import type { FastifyInstance } from 'fastify'
import * as webpush from 'web-push'
import { z } from 'zod'
import { pool } from './db.js'
import { bus } from './events.js'

let publicKey = ''

export async function initPush() {
  const read = async () => {
    const { rows } = await pool.query("select key, value from kv where key in ('vapid_public', 'vapid_private')")
    return Object.fromEntries(rows.map(r => [r.key, r.value]))
  }
  let saved = await read()
  if ((!saved.vapid_public || !saved.vapid_private) && !(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY)) {
    const keys = webpush.generateVAPIDKeys()
    await pool.query(
      `insert into kv (key, value) values ('vapid_public', $1), ('vapid_private', $2) on conflict (key) do nothing`,
      [keys.publicKey, keys.privateKey]
    )
    saved = await read()
  }
  const pub = process.env.VAPID_PUBLIC_KEY ?? saved.vapid_public
  const priv = process.env.VAPID_PRIVATE_KEY ?? saved.vapid_private
  webpush.setVapidDetails('mailto:admin@krikbuzz.live', pub, priv)
  publicKey = pub
}

const subscription = z.object({
  endpoint: z.string().url().max(1000),
  keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(100) })
})

async function notifyAll(payload: object) {
  const { rows } = await pool.query('select endpoint, keys from push_subscriptions')
  const data = JSON.stringify(payload)
  for (let i = 0; i < rows.length; i += 50) {
    await Promise.all(
      rows.slice(i, i + 50).map(async r => {
        try {
          await webpush.sendNotification({ endpoint: r.endpoint, keys: r.keys }, data, { TTL: 60 })
        } catch (err: any) {
          if (err.statusCode === 404 || err.statusCode === 410) {
            await pool.query('delete from push_subscriptions where endpoint = $1', [r.endpoint])
          }
        }
      })
    )
  }
}

export function registerWicketPush() {
  bus.on('ball', b => {
    if (!b.wicket) return
    notifyAll({
      title: `WICKET! ${b.outPlayer} ${b.wicketKind}`,
      body: `${b.bowler} strikes. ${b.score.runs}/${b.score.wickets}`,
      url: `/?match=${b.matchId}`
    }).catch(() => {})
  })
}

export async function pushRoutes(app: FastifyInstance) {
  app.get('/api/push/key', async () => ({ publicKey }))

  app.post('/api/push/subscribe', async (req, reply) => {
    const sub = subscription.parse((req.body as any)?.subscription ?? req.body)
    await pool.query(
      `insert into push_subscriptions (endpoint, keys) values ($1, $2)
       on conflict (endpoint) do update set keys = excluded.keys`,
      [sub.endpoint, JSON.stringify(sub.keys)]
    )
    return reply.code(201).send({ ok: true })
  })

  app.post('/api/push/unsubscribe', async req => {
    const { endpoint } = z.object({ endpoint: z.string() }).parse(req.body)
    await pool.query('delete from push_subscriptions where endpoint = $1', [endpoint])
    return { ok: true }
  })
}
