import type { Tx } from '../../packages/database/db.ts'
import type { ConfirmChannel, ConsumeMessage } from 'amqplib'
import { setTimeout as wait } from 'node:timers/promises'

export async function claim(t: Tx, id: string) {
  const [event] = await t`select e.*,s.secret,s.timeout,s.target,s.backoff,s.attempts as maximum,
(s.enabled and b.enabled and (b.policy->'flags'->>'hooks')::boolean) as active
from events e join businesses b on e.biz=b.id join subscriptions s on s.id=e.subscription
where e.id=${id} for update of e skip locked`
  if (event) return event
  // The relay can still hold the lock with published=null until its broker confirm.
  // An ordinary MVCC read distinguishes a skipped row from a deleted event.
  const [existing] = await t`select id from events where id=${id}`
  return existing ? 'locked' : undefined
}

export async function deferLocked(
  channel: Pick<ConfirmChannel, 'sendToQueue'>,
  queue: string,
  msg: Pick<ConsumeMessage, 'content'>,
) {
  // Avoid spinning on an otherwise empty queue. A nack can put the same job
  // back at the head. Confirm a persistent copy at the tail before allowing ack.
  await wait(20)
  await new Promise<void>((resolve, reject) => {
    channel.sendToQueue(queue, msg.content, { persistent: true }, (error) =>
      error ? reject(error) : resolve(),
    )
  })
}
