import 'reflect-metadata'
import { Module, HttpException, type ArgumentsHost } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import { FastifyAdapter } from '@nestjs/platform-fastify'
import type { FastifyInstance, FastifyReply } from 'fastify'
import { PlatformModule, CalendarCache } from './platform.ts'
import { SessionsModule } from './sessions.ts'
import { QueriesModule } from './queries.ts'
import { CommandsModule } from './commands.ts'
import { streams } from './stream.ts'
import cookie from '@fastify/cookie'
import { z } from 'zod'
import { Counter, Histogram, Gauge, register, collectDefaultMetrics } from 'prom-client'
import { db } from '../../packages/database/db.ts'
import { readFile } from 'node:fs/promises'
import { hostname } from 'node:os'
if (process.env.DEMO !== '1') throw Error('Demo only')
@Module({ imports: [PlatformModule, SessionsModule, QueriesModule, CommandsModule] })
class ApiModule {}
const adapter = new FastifyAdapter({ bodyLimit: 65536 })
const nest = await NestFactory.create(ApiModule, adapter, { bodyParser: false })
const app: FastifyInstance = adapter.getInstance()
await app.register(cookie)
streams(app, nest.get(CalendarCache).redis)
collectDefaultMetrics()
const count = new Counter({ name: 'ipa_requests', help: 'Requests', labelNames: ['code', 'route'] })
const latency = new Histogram({
  name: 'ipa_latency_seconds',
  help: 'API latency',
  buckets: [0.01, 0.05, 0.1, 0.25, 0.5, 1, 2, 5],
})
new Gauge({
  name: 'ipa_state',
  help: 'Operational totals',
  labelNames: ['metric'],
  async collect() {
    const [r] =
      await db`select (select count(*) from bookings where status!='cancelled') active,count(*) filter(where delivered is null and not exhausted) pending,coalesce(max(extract(epoch from now()-created)) filter(where delivered is null and not exhausted),0) oldest,sum(attempts) retries,count(*) filter(where exhausted) failed,(select count(*) from pg_stat_activity where datname=current_database()) connections from events`
    for (const [metric, n] of Object.entries(r)) this.set({ metric }, Number(n))
  },
})
app.get('/metrics', async (_, r) => r.type(register.contentType).send(await register.metrics()))
app.get('/health', async () => {
  await db`select 1`
  return { instance: hostname() }
})
app.addHook('onResponse', async (req, r) => {
  count.inc({ route: req.routeOptions.url || 'other', code: r.statusCode })
  latency.observe(r.elapsedTime / 1000)
})

type Failure = Error & { code?: string; statusCode?: number }
function respond(e: Failure, r: FastifyReply) {
  const conflict = ['23P01', '23505', '40P01', '40001'].includes(e.code ?? '')
  const status = conflict
    ? 409
    : e instanceof z.ZodError || ['23503', '22021', '22P02'].includes(e.code ?? '')
      ? 400
      : e instanceof HttpException
        ? e.getStatus()
        : (e.statusCode ?? 500)
  if (status >= 500) console.error('request failed', r.request.id, e.code ?? e.name)
  r.code(status).send({
    error: conflict
      ? 'Конфликт изменений'
      : status >= 500
        ? 'Ошибка сервера'
        : e.statusCode || e instanceof HttpException
          ? e.message
          : 'Проверьте поля',
  })
}
nest.useGlobalFilters({
  catch(e: Failure, host: ArgumentsHost) {
    respond(e, host.switchToHttp().getResponse())
  },
})
app.get('/*', async (req, r) => {
  const path = req.url.split('?')[0]
  if (/^\/assets\/[\w.-]+\.(js|css)$/.test(path))
    return r.type(path.endsWith('.js') ? 'application/javascript' : 'text/css').send(
      await readFile('dist' + path).catch(() => {
        throw Object.assign(Error('Missing asset'), { statusCode: 404 })
      }),
    )
  if (path.startsWith('/api/')) return r.code(404).send({ error: 'Не найдено' })
  return r.type('text/html').send(await readFile('dist/index.html'))
})

nest.enableShutdownHooks()
await nest.listen(Number(process.env.PORT ?? 3000), process.env.HOST ?? '0.0.0.0')
