import { Resource } from './rest.ts'
import { Inject, Injectable, Module, Controller, UseGuards, Post, HttpCode } from '@nestjs/common'
import { z } from 'zod'
import { requireThat as check } from '../../packages/domain/pricing.ts'
import { Access, Current, type Scope } from './access.ts'
import { PlatformModule, SQL, type Database } from './platform.ts'
import { Res } from '@nestjs/common'
import type { FastifyReply } from 'fastify'
import { phone } from '../../packages/contracts/index.ts'
@Injectable()
class Sessions {
  constructor(@Inject(SQL) private readonly db: Database) {}
  async login({ p, sid }: Scope, r: FastifyReply) {
    check(p.code === '0000', 'Неверный код', 401)
    const who = phone.parse(p.phone)
    const s = await this.db.begin(async (t) => {
      await t`delete from sessions where expires<=now() or id=${sid ?? null}`
      await t`insert into users values(${who}) on conflict do nothing`
      const [session] = await t`insert into sessions(phone) values(${who}) returning id`
      return session
    })
    r.setCookie('sid', s.id, { httpOnly: true, sameSite: 'strict', path: '/' })
    return { ok: true }
  }
  async logout({ sid }: Scope, r: FastifyReply) {
    const db = this.db
    if (sid) await db`delete from sessions where id=${sid}`
    r.clearCookie('sid', { path: '/' })
    return { ok: true }
  }
  async me({ actor }: Scope) {
    const db = this.db
    return {
      phone: actor,
      businesses: actor
        ? await db`select b.id,b.name from memberships m join businesses b on m.biz=b.id where phone=${actor} order by b.name`
        : [],
    }
  }
  async mine({ actor, p }: Scope) {
    const db = this.db
    return db`select k.*,h.name,b.name company,b.zone,b.currency,(b.policy->>'cancelHours')::int as "cancelHours",s.name site from bookings k join halls h on h.id=k.hall join sites s on s.id=h.site join businesses b on b.id=k.biz where k.phone=${actor!} order by (k.starts>=now()) desc,k.starts,k.id offset ${z
      .number()
      .int()
      .nonnegative()
      .max(2147483647)
      .parse(p.offset ?? 0)} limit 50`
  }
}
@Controller('api/v1')
@UseGuards(Access)
class SessionsController {
  constructor(@Inject(Sessions) private readonly service: Sessions) {}
  @Post('login') @HttpCode(200) login(
    @Current() scope: Scope,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    return this.service.login(scope, reply)
  }
  @Post('logout') @HttpCode(200) logout(
    @Current() scope: Scope,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    return this.service.logout(scope, reply)
  }
  @Post('me') @HttpCode(200) me(@Current() scope: Scope) {
    return this.service.me(scope)
  }
  @Post('mine') @HttpCode(200) mine(@Current() scope: Scope) {
    return this.service.mine(scope)
  }
}
@Controller('api/v2')
@UseGuards(Access)
class SessionResources {
  constructor(@Inject(Sessions) private readonly service: Sessions) {}
  @Resource('login') login(
    @Current() scope: Scope,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    return this.service.login(scope, reply)
  }
  @Resource('me') me(@Current() scope: Scope) {
    return this.service.me(scope)
  }
  @Resource('logout') logout(
    @Current() scope: Scope,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    return this.service.logout(scope, reply)
  }
  @Resource('mine') mine(@Current() scope: Scope) {
    return this.service.mine(scope)
  }
}
@Module({
  imports: [PlatformModule],
  controllers: [SessionsController, SessionResources],
  providers: [Access, Sessions],
})
export class SessionsModule {}
