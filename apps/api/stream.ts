import type { FastifyInstance } from 'fastify'
import type { Redis } from 'ioredis'
import type { ServerResponse } from 'node:http'
import { z } from 'zod'
export function streams(app: FastifyInstance, redis: Redis) {
  const viewers = new Map<string, Set<ServerResponse>>()
  const sub = redis.duplicate({ enableOfflineQueue: true })
  sub.on('error', () => {})
  void sub.subscribe('calendar')
  sub.on('message', (_, biz) => {
    for (const r of viewers.get(biz) ?? []) r.write('data: changed\n\n')
  })
  app.get('/api/v1/live/:biz', async (req, reply) => {
    const { biz } = z.object({ biz: z.uuid() }).parse(req.params)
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
    const ping = setInterval(() => r.write(': ping\n\n'), 15000)
    r.on('close', () => {
      clearInterval(ping)
      group.delete(r)
      if (!group.size) viewers.delete(biz)
    })
  })
}
