import amqp from 'amqplib'
import { createHmac } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'
import { db } from '../../packages/database/db.ts'
import { createServer } from 'node:http'
import { Counter, Gauge, register } from 'prom-client'
const consumed = new Counter({ name: 'ipa_consumed', help: 'Received deliveries' })
const depth = new Gauge({ name: 'ipa_queue_depth', help: 'Ready jobs' })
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
    worker = await conn.createChannel()
  await relay.assertQueue(queue, { durable: true })
  await worker.prefetch(4)
  await worker.consume(queue, async (msg) => {
    if (!msg) return
    consumed.inc()
    try {
      await db.begin(async (t) => {
        const [e] =
          await t`select e.*,b.secret from events e join businesses b on e.biz=b.id where e.id=${msg.content.toString()} for update of e`
        if (!e || e.delivered || e.attempts >= 5 || !e.published) return
        const body = JSON.stringify({ eventId: e.id, ...e.body })
        const signature = createHmac('sha256', e.secret).update(body).digest('hex')
        try {
          const response = await fetch(process.env.MOCK_URL! + '/hook', {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-signature': signature },
            body,
            signal: AbortSignal.timeout(3000),
          })
          if (!response.ok) throw Error('HTTP ' + response.status)
        } catch (err) {
          await t`update events set error=${String(err)},attempts=attempts+1,published=null,next_try=now()+power(2,attempts+1)*interval '1 second' where id=${e.id}`
          return
        }
        await t`update events set delivered=now(),error=null where id=${e.id}`
      })
      worker.ack(msg)
    } catch {
      worker.nack(msg, false, true)
    }
  })
  while (true) {
    // Keep the claim locked until broker confirmation. A crash rolls the claim back.
    const sent = await db.begin(async (t) => {
      const [e] =
        await t`select id from events where published is null and attempts<5 and next_try<=now() order by next_try limit 1 for update skip locked`
      if (!e) return false
      relay.sendToQueue(queue, Buffer.from(e.id), { persistent: true })
      await relay.waitForConfirms()
      await t`update events set published=now() where id=${e.id}`
      return true
    })
    if (!sent) {
      depth.set((await relay.checkQueue(queue)).messageCount)
      await wait(600)
    }
  }
}
start().catch((e) => {
  console.error(e.message)
  process.exit(1)
})
