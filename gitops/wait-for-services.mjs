import process from 'node:process'
import { clearTimeout, setTimeout } from 'node:timers'
import console from 'node:console'
import { Redis } from 'ioredis'
import amqp from 'amqplib'
import { setTimeout as sleep } from 'node:timers/promises'

const deadline = setTimeout(() => {
  console.error('Redis or RabbitMQ unavailable after 120 seconds')
  process.exit(1)
}, 120_000)

const redis = new Redis(process.env.REDIS_URL, { maxRetriesPerRequest: 1 })
redis.on('error', (err) => console.warn(err.message))
for (;;) {
  try {
    if ((await redis.ping()) !== 'PONG') throw new Error('Redis not ready')
    const connection = await amqp.connect(process.env.AMQP_URL)
    await connection.close()
    break
  } catch (err) {
    console.warn(err.message)
    await sleep(2000)
  }
}
redis.disconnect()
clearTimeout(deadline)
