import { claim, deferLocked } from './claim.ts'
import { destinations } from '../../packages/domain/hooks.ts'
import amqp from 'amqplib'
import { createHmac } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'
import { db } from '../../packages/database/db.ts'
import { createServer } from 'node:http'
import { Counter, Gauge, register } from 'prom-client'
const consumed = new Counter({ name: 'ipa_consumed', help: 'Received deliveries' })

createServer(async (_, r) => {
  r.setHeader('content-type', register.contentType)
  r.end(await register.metrics())
}).listen(3000)
const queue = 'webhook.v1'
async function start() {
  const conn = await amqp.connect(process.env.AMQP_URL!)
  conn.on('error', () => {})
  conn.on('close', () => process.exit(1))
  const relay = await conn.createConfirmChannel(),
    worker = await conn.createConfirmChannel()
  await relay.assertQueue(queue, { durable: true })
  const monitor = await conn.createChannel()
  new Gauge({
    name: 'ipa_queue_depth',
    help: 'Ready jobs',
    async collect() {
      this.set((await monitor.checkQueue(queue)).messageCount)
    },
  })
  // Leave pool headroom for the mock receiver while workers wait for HTTP.
  await worker.prefetch(2)
  await worker.consume(queue, async (msg) => {
    if (!msg) return
    consumed.inc()
    try {
      const result = await db.begin(async (t) => {
        const e = await claim(t, msg.content.toString())
        if (e === 'locked') return 'locked' as const
        if (!e || e.delivered || e.exhausted || !e.published) return
        if (!e.active) {
          await t`update events set exhausted=true,error='Отключено' where id=${e.id}`
          return
        }
        const body = JSON.stringify({ eventId: e.id, subscription: e.subscription, ...e.body })
        const signature = createHmac('sha256', e.secret).update(body).digest('hex')
        try {
          const response = await fetch(destinations.get(e.target)!, {
            method: 'POST',
            redirect: 'error',
            headers: { 'content-type': 'application/json', 'x-signature': signature },
            body,
            signal: AbortSignal.timeout(e.timeout),
          })
          await response.body?.cancel()
          if (!response.ok) throw Error('HTTP ' + response.status)
        } catch (err) {
          await t`update events set error=${String(err)},history=history||jsonb_build_object('at',now(),'error',${String(err)}::text),attempts=attempts+1,exhausted=attempts+1>=${e.maximum},published=null,next_try=now()+least(300,${e.backoff}*power(2,attempts))*interval '1 second' where id=${e.id}`
          return
        }
        await t`update events set delivered=now(),error=null,history=history||jsonb_build_object('at',now(),'error',null) where id=${e.id}`
      })
      if (result === 'locked') await deferLocked(worker, queue, msg)
      worker.ack(msg)
    } catch (error) {
      console.error('Delivery transaction failed', (error as Error).message)
      await wait(500)
      worker.nack(msg, false, true)
    }
  })
  while (true) {
    // Keep the claim locked until broker confirmation. A crash rolls the claim back.
    const sent = await db.begin(async (t) => {
      const [e] =
        await t`select id from events where published is null and not exhausted and next_try<=now() order by next_try limit 1 for update skip locked`
      if (!e) return false
      relay.sendToQueue(queue, Buffer.from(e.id), { persistent: true })
      await relay.waitForConfirms()
      await t`update events set published=now() where id=${e.id}`
      return true
    })
    if (!sent) {
      await wait(600)
    }
  }
}
start().catch((e) => {
  console.error(e.message)
  process.exit(1)
})
