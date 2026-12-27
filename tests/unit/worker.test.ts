import { expect, it, vi } from 'vitest'
import type { ConfirmChannel } from 'amqplib'
import { declareQueues, deferLocked } from '../../apps/worker/claim'

it('waits for confirmation of the persistent replacement before returning', async () => {
  const msg = { content: Buffer.from('event-id') }
  let confirm: () => void
  const sendToQueue = vi.fn<ConfirmChannel['sendToQueue']>((_, __, ___, callback) => {
    confirm = () => callback!(null, {})
    return true
  })
  const finished = vi.fn()
  const pending = deferLocked({ sendToQueue }, 'locked', msg).then(finished)
  await vi.waitFor(() => expect(sendToQueue).toHaveBeenCalledOnce())
  expect(sendToQueue).toHaveBeenCalledWith(
    'webhook.v1.locked',
    msg.content,
    { persistent: true },
    expect.any(Function),
  )
  expect(finished).not.toHaveBeenCalled()
  confirm!()
  await pending
  expect(finished).toHaveBeenCalledOnce()
})

it('rejects on broker failure so the original delivery can be requeued', async () => {
  await expect(
    deferLocked(
      {
        sendToQueue(_queue, _body, _options, callback) {
          callback!(Error('nack'), {})
          return true
        },
      },
      'locked',
      { content: Buffer.from('event-id') },
    ),
  ).rejects.toThrow('nack')
})

it('holds locked events in a durable delay queue that confirms the return to the main queue', async () => {
  const assertQueue = vi.fn<ConfirmChannel['assertQueue']>(async (queue = '') => ({
    queue,
    messageCount: 0,
    consumerCount: 0,
  }))
  await declareQueues({ assertQueue })
  expect(assertQueue).toHaveBeenNthCalledWith(1, 'webhook.v1', { durable: true })
  expect(assertQueue).toHaveBeenNthCalledWith(2, 'webhook.v1.locked', {
    durable: true,
    arguments: {
      'x-queue-type': 'quorum',
      'x-message-ttl': 5000,
      'x-overflow': 'reject-publish',
      'x-dead-letter-strategy': 'at-least-once',
      'x-dead-letter-exchange': '',
      'x-dead-letter-routing-key': 'webhook.v1',
    },
  })
})

it('rechecks a pending relay commit without a five second detour', async () => {
  const sendToQueue = vi.fn<ConfirmChannel['sendToQueue']>((_, __, ___, callback) => {
    callback!(null, {})
    return true
  })
  const content = Buffer.from('event-id')
  await deferLocked({ sendToQueue }, 'publishing', { content })
  expect(sendToQueue).toHaveBeenCalledWith(
    'webhook.v1',
    content,
    { persistent: true },
    expect.any(Function),
  )
})

it('releases the relay when a connected broker never confirms', async () => {
  vi.useFakeTimers()
  try {
    const pending = deferLocked({ sendToQueue: () => true }, 'locked', {
      content: Buffer.from('event'),
    })
    const check = expect(pending).rejects.toThrow('Broker confirm timed out')
    await vi.advanceTimersByTimeAsync(10000)
    await check
  } finally {
    vi.useRealTimers()
  }
})
