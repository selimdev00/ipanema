import { streamPath } from '../../packages/contracts/http.ts'
import type { FastifyInstance } from 'fastify'
import type { Redis } from 'ioredis'
import type { ServerResponse } from 'node:http'
import { z } from 'zod'
// Cache commands fail fast. Subscription setup may take longer on a cold replica.
// Keep serving the polling endpoint until the subscription is acknowledged.
export function subscribeCalendar(sub: Pick<Redis, 'subscribe'>, retryMs = 1500) {
  let stopped = false
  let timer: NodeJS.Timeout | undefined
  async function connect() {
    try {
      await sub.subscribe('calendar')
    } catch {
      if (!stopped) timer = setTimeout(connect, retryMs)
    }
  }
  void connect()
  return () => {
    stopped = true
    clearTimeout(timer)
  }
}
export function streams(app: FastifyInstance, redis: Redis) {
  const viewers = new Map<string, Set<ServerResponse>>()
  const sub = redis.duplicate({ enableOfflineQueue: true, commandTimeout: 10000 })
  sub.on('error', () => {})
  const stop = subscribeCalendar(sub)
  app.addHook('preClose', async () => {
    stop()
    for (const group of viewers.values()) for (const response of group) response.end()
    sub.disconnect()
  })
  sub.on('message', (_, biz) => {
    for (const r of viewers.get(biz) ?? []) if (!r.writableNeedDrain) r.write('data: changed\n\n')
  })
  for (const path of ['/api/v1/live/:biz', '/api/v2/' + streamPath])
    app.get(path, async (req, reply) => {
      const { biz } = z.object({ biz: z.uuid().toLowerCase() }).parse(req.params)
      reply.hijack()
      const r = reply.raw
      r.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'X-Accel-Buffering': 'no',
        'X-Instance': process.env.HOSTNAME ?? 'local',
      })
      r.write('retry: 2000\n\n')
      const group = viewers.get(biz) ?? new Set()
      group.add(r)
      viewers.set(biz, group)
      const ping = setInterval(
        () => (r.writableNeedDrain ? r.destroy() : r.write(': ping\n\n')),
        15000,
      )
      r.on('close', () => {
        clearInterval(ping)
        group.delete(r)
        if (!group.size) viewers.delete(biz)
      })
    })
}
