import { expect, it, vi } from 'vitest'
import type { ConfirmChannel } from 'amqplib'
import { deferLocked } from '../../apps/worker/claim'

it('waits for confirmation of the persistent replacement before returning', async () => {
  const msg = { content: Buffer.from('event-id') }
  let confirm: () => void
  const sendToQueue = vi.fn<ConfirmChannel['sendToQueue']>((_, __, ___, callback) => {
    confirm = () => callback!(null, {})
    return true
  })
  const finished = vi.fn()
  const pending = deferLocked({ sendToQueue }, 'webhook.v1', msg).then(finished)
  await vi.waitFor(() => expect(sendToQueue).toHaveBeenCalledOnce())
  expect(sendToQueue).toHaveBeenCalledWith(
    'webhook.v1',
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
      'webhook.v1',
      { content: Buffer.from('event-id') },
    ),
  ).rejects.toThrow('nack')
})
