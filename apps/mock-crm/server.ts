import Fastify from 'fastify'
import { createHmac } from 'node:crypto'
import { db } from '../../packages/database/db.ts'
const app = Fastify()
app.post('/hook', async (req, r) => {
  const body = req.body as { eventId: string; biz: string }
  const [b] = await db`select secret from businesses where id=${body.biz}`
  if (
    !b ||
    createHmac('sha256', b.secret).update(JSON.stringify(body)).digest('hex') !==
      req.headers['x-signature']
  )
    return r.code(401).send()
  await db`insert into receipts values(${body.eventId},${db.json(body)}) on conflict do nothing`
  return { ok: true }
})
await app.listen({ host: '0.0.0.0', port: 3000 })
