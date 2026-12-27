import { Inject, Injectable, Module, type OnApplicationShutdown } from '@nestjs/common'
import { Redis } from 'ioredis'
import { db } from '../../packages/database/db.ts'
import { requireThat as check } from '../../packages/domain/pricing.ts'
import { Counter } from 'prom-client'
export const SQL = Symbol('postgres')
export type Database = typeof db
const hits = new Counter({ name: 'ipa_cache_hits', help: 'Cache hits' })
const degraded = new Counter({ name: 'ipa_redis_errors', help: 'Redis failures' })
@Injectable()
export class CalendarCache implements OnApplicationShutdown {
  readonly redis = new Redis(process.env.REDIS_URL!, {
    enableOfflineQueue: false,
    commandTimeout: 400,
  })
  private readonly local = new Map<string, number>()
  private minute = 0
  constructor() {
    this.redis.on('error', () => degraded.inc())
  }
  async limit(scope: string, limit: number) {
    const minute = Math.floor(Date.now() / 60000)
    if (this.minute !== minute) {
      this.local.clear()
      this.minute = minute
    }
    const key = 'rate:' + scope + ':' + minute
    const result = await this.redis
      .multi()
      .incr(key)
      .expire(key, 65)
      .exec()
      .catch(() => null)
    let count = Number(result?.[0]?.[1])
    if (!count) {
      degraded.inc()
      count = (this.local.get(scope) ?? 0) + 1
      if (this.local.size < 10000 || this.local.has(scope)) this.local.set(scope, count)
      else check(false, 'Слишком много запросов', 429)
    }
    check(count <= limit, 'Слишком много запросов', 429)
  }
  async halls(key: string, load: () => Promise<unknown>) {
    const cached = await this.redis.get(key).catch(() => null)
    if (cached) {
      try {
        const rows = JSON.parse(cached)
        if (Array.isArray(rows)) {
          hits.inc()
          return rows
        }
      } catch {
        degraded.inc()
      }
    }
    const rows = await load()
    await this.redis.set(key, JSON.stringify(rows), 'EX', 30).catch(() => degraded.inc())
    return rows
  }
  async changed(biz: string) {
    await this.redis.publish('calendar', biz).catch(() => degraded.inc())
  }
  onApplicationShutdown() {
    this.redis.disconnect()
  }
}
@Injectable()
class Pool implements OnApplicationShutdown {
  constructor(@Inject(SQL) private readonly sql: Database) {}
  async onApplicationShutdown() {
    await this.sql.end({ timeout: 4 })
  }
}
@Module({
  providers: [{ provide: SQL, useValue: db }, Pool, CalendarCache],
  exports: [SQL, CalendarCache],
})
export class PlatformModule {}
