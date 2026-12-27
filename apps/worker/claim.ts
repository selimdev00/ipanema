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
  const [existing] = await t`select published from events where id=${id}`
  if (!existing) return
  return existing.published ? 'locked' : 'publishing'
}

export const queue = 'webhook.v1'
const delayed = queue + '.locked'

export async function declareQueues(channel: Pick<ConfirmChannel, 'assertQueue'>) {
  await channel.assertQueue(queue, { durable: true })
  // Keep the delayed copy until the main queue confirms the return.
  await channel.assertQueue(delayed, {
    durable: true,
    arguments: {
      'x-queue-type': 'quorum',
      'x-message-ttl': 5000,
      'x-overflow': 'reject-publish',
      'x-dead-letter-strategy': 'at-least-once',
      'x-dead-letter-exchange': '',
      'x-dead-letter-routing-key': queue,
    },
  })
}

export async function deferLocked(
  channel: Pick<ConfirmChannel, 'sendToQueue'>,
  state: 'locked' | 'publishing',
  msg: Pick<ConsumeMessage, 'content'>,
) {
  // A concurrent relay commit normally takes milliseconds. Do not penalize
  // new deliveries with the full delay used for already published events.
  if (state === 'publishing') await wait(20)
  const target = state === 'publishing' ? queue : delayed
  await publish(channel, target, msg.content)
}

// A blocked broker can keep TCP alive without confirming a publish. Bound both
// the database lock in the relay and the wait before acknowledging a replacement.
export function publish(
  channel: Pick<ConfirmChannel, 'sendToQueue'>,
  target: string,
  content: Buffer,
) {
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('Broker confirm timed out')), 10000)
    try {
      channel.sendToQueue(target, content, { persistent: true }, (error) => {
        clearTimeout(timer)
        if (error) reject(error)
        else resolve()
      })
    } catch (error) {
      clearTimeout(timer)
      reject(error)
    }
  })
}
