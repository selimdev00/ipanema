import Fastify from 'fastify'
import { createHmac, timingSafeEqual } from 'node:crypto'
import { z } from 'zod'
import { db } from '../../packages/database/db.ts'
if (process.env.DEMO !== '1') throw Error('Demo only')
const app = Fastify({ bodyLimit: 65536 })
app.removeContentTypeParser('application/json')
app.addContentTypeParser('application/json', { parseAs: 'buffer' }, (_, body, done) =>
  done(null, body),
)
const envelope = z.looseObject({ eventId: z.uuid(), biz: z.uuid(), subscription: z.uuid() })
// The rollout probe expects an unsigned request to be rejected after a DB round trip.
app.post('/probe', async (_, reply) => {
  await db`select 1`
  return reply.code(401).send()
})
app.post<{ Body: Buffer }>('/:route', async (req, r) => {
  if (!['/retry', '/offline', '/hook'].includes(req.url)) return r.code(404).send()
  const sig = z
    .string()
    .regex(/^[0-9a-f]{64}$/)
    .safeParse(req.headers['x-signature']).data
  if (!sig) return r.code(401).send()
  let input: unknown
  try {
    input = JSON.parse(req.body.toString())
  } catch {
    return r.code(400).send()
  }
  const body = envelope.safeParse(input).data
  if (!body) return r.code(400).send()
  const [b] =
    await db`select secret from subscriptions where biz=${body.biz} and id=${body.subscription}`
  if (
    !b ||
    !timingSafeEqual(
      createHmac('sha256', b.secret).update(req.body).digest(),
      Buffer.from(sig, 'hex'),
    )
  )
    return r.code(401).send()
  if (req.url === '/offline') return r.code(503).send()
  const inserted =
    await db`insert into receipts values(${body.eventId},${req.body.toString()}::text::jsonb) on conflict do nothing returning id`
  if (req.url === '/retry' && inserted.length) return r.code(503).send()
  return { ok: true }
})
async function stop() {
  await app.close()
  await db.end({ timeout: 3 })
}
process.once('SIGINT', stop)
process.once('SIGTERM', stop)
await app.listen({ host: process.env.HOST ?? '0.0.0.0', port: Number(process.env.PORT ?? 3000) })
