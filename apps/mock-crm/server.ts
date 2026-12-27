import Fastify from 'fastify'
import { createHmac } from 'node:crypto'
import { db } from '../../packages/database/db.ts'
const app = Fastify()
app.post('/:route', async (req, r) => {
  const body = req.body as { eventId: string; biz: string; subscription: string }
  const [b] =
    await db`select secret from subscriptions where biz=${body.biz} and id=${body.subscription}`
  if (
    !b ||
    createHmac('sha256', b.secret).update(JSON.stringify(body)).digest('hex') !==
      req.headers['x-signature']
  )
    return r.code(401).send()
  if (req.url === '/offline') return r.code(503).send()
  const inserted =
    await db`insert into receipts values(${body.eventId},${db.json(body)}) on conflict do nothing returning id`
  if (req.url === '/retry' && inserted.length) return r.code(503).send()
  return { ok: true }
})
await app.listen({ host: '0.0.0.0', port: 3000 })
