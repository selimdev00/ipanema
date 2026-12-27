import { declareQueues, publish, queue } from './claim.ts'
import { deliver } from './delivery.ts'
import amqp, { type Channel, type ChannelModel, type ConsumeMessage } from 'amqplib'
import { setTimeout as wait } from 'node:timers/promises'
import { createServer } from 'node:http'
import { Counter, Gauge, register, collectDefaultMetrics } from 'prom-client'
import { db } from '../../packages/database/db.ts'

if (process.env.DEMO !== '1') throw Error('Demo only')
collectDefaultMetrics()
const consumed = new Counter({ name: 'ipa_consumed', help: 'Received deliveries' })
const recovered = new Counter({ name: 'ipa_republished', help: 'Expired publication leases' })
const failures = new Counter({ name: 'ipa_worker_errors', help: 'Worker infrastructure failures' })
let monitor: Channel | undefined
new Gauge({
  name: 'ipa_queue_depth',
  help: 'Ready jobs',
  async collect() {
    if (!monitor) throw Error('Broker offline')
    this.set((await monitor.checkQueue(queue)).messageCount)
  },
})
const server = createServer(async (_, r) => {
  try {
    r.setHeader('content-type', register.contentType)
    r.end(await register.metrics())
  } catch {
    r.writeHead(503).end()
  }
}).listen(Number(process.env.PORT ?? 3000), process.env.HOST ?? '0.0.0.0')
let stopping = false
function stop() {
  stopping = true
  server.close()
  setTimeout(() => process.exit(1), 8500).unref()
}
process.once('SIGINT', stop)
process.once('SIGTERM', stop)

async function relayOne(channel: amqp.ConfirmChannel) {
  const row = await db.begin(async (t) => {
    const [event] = await t`select id,published from events
 where delivered is null and not exhausted and next_try<=now()
 and (published is null or published<now()-interval '5 minutes')
 order by next_try limit 1 for update skip locked`
    if (!event) return
    await publish(channel, queue, Buffer.from(event.id))
    await t`update events set published=clock_timestamp() where id=${event.id}`
    return event
  })
  if (row?.published) recovered.inc()
  return !!row
}

async function run(conn: ChannelModel) {
  let disconnected = false
  function lost() {
    disconnected = true
    monitor = undefined
  }
  conn.on('error', lost).on('close', lost)
  const relay = await conn.createConfirmChannel()
  relay.on('error', lost).on('close', lost)
  await declareQueues(relay)
  const worker = await conn.createConfirmChannel()
  worker.on('error', lost).on('close', lost)
  await worker.prefetch(2)
  const active = new Set<Promise<void>>()
  async function consume(msg: ConsumeMessage) {
    consumed.inc()
    try {
      await deliver(db, worker, msg)
      if (!disconnected) worker.ack(msg)
    } catch {
      failures.inc()
      await wait(500)
      if (!disconnected) worker.nack(msg, false, true)
    }
  }
  const { consumerTag } = await worker.consume(queue, (msg) => {
    if (!msg) {
      lost()
      return
    }
    const task = consume(msg)
      .catch(lost)
      .finally(() => active.delete(task))
    active.add(task)
  })
  try {
    monitor = await conn.createChannel()
    monitor.on('error', lost).on('close', lost)
    while (!disconnected && !stopping) {
      if (!(await relayOne(relay))) await wait(600)
    }
  } finally {
    monitor = undefined
    if (!disconnected) await worker.cancel(consumerTag).catch(lost)
    await Promise.allSettled(active)
  }
}
while (!stopping) {
  let conn: ChannelModel | undefined
  try {
    conn = await amqp.connect(process.env.AMQP_URL!, { timeout: 5000 })
    await run(conn)
  } catch (error) {
    console.warn('Worker connection or relay failed', (error as Error).name)
  } finally {
    await conn?.close().catch(() => {})
  }
  if (!stopping) {
    failures.inc()
    await wait(1500)
  }
}
await db.end({ timeout: 2 })
