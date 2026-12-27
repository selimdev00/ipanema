import { claim, deferLocked } from './claim.ts'
import type { ConfirmChannel, ConsumeMessage } from 'amqplib'
import { destinations } from '../../packages/domain/hooks.ts'
import { createHmac } from 'node:crypto'
import { z } from 'zod'
import type { db as database } from '../../packages/database/db.ts'
export async function deliver(db: typeof database, worker: ConfirmChannel, msg: ConsumeMessage) {
  if (!z.uuid().safeParse(msg.content.toString()).success) {
    console.warn('Discarding invalid event ID')
    return
  }
  const result = await db.begin(async (t) => {
    const e = await claim(t, msg.content.toString())
    if (e === 'locked' || e === 'publishing') return e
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
      await t`update events set error=${String(err)},history=history||jsonb_build_object('at',clock_timestamp(),'error',${String(err)}::text),attempts=attempts+1,exhausted=attempts+1>=${e.maximum},published=null,next_try=clock_timestamp()+least(300,${e.backoff}*power(2,attempts))*interval '1 second' where id=${e.id}`
      return
    }
    await t`update events set delivered=clock_timestamp(),error=null,history=history||jsonb_build_object('at',clock_timestamp(),'error',null) where id=${e.id}`
  })
  if (result) await deferLocked(worker, result, msg)
}
