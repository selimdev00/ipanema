import { routes, streamPath, type Endpoint } from '../../../../packages/contracts/http'
import { useEffect } from 'react'
import { QueryClient, useQuery } from '@tanstack/react-query'
export const client = new QueryClient({
  defaultOptions: { queries: { retry: false, staleTime: 5000 } },
})
export async function api<T = unknown>(
  op: Endpoint,
  p: Record<string, unknown> = {},
  key = crypto.randomUUID(),
): Promise<T> {
  const [method, template] = routes[op]
  const fields = { ...p }
  const path = template.replace(/:(biz|id)/g, (_, name: string) => {
    const value = fields[name]
    if (typeof value !== 'string' || !value) throw Error('Нет идентификатора')
    delete fields[name]
    return encodeURIComponent(value)
  })
  const params = new URLSearchParams()
  const read = method === 'GET' || method === 'DELETE'
  if (read)
    for (const [name, value] of Object.entries(fields)) {
      if (value !== undefined) params.set(name, String(value))
    }
  const res = await fetch('/api/v2/' + path + (params.size ? '?' + params : ''), {
    method,
    headers: read
      ? method === 'DELETE'
        ? { 'Idempotency-Key': key }
        : {}
      : { 'Content-Type': 'application/json', 'Idempotency-Key': key },
    body: read ? undefined : JSON.stringify(fields),
  }).catch(() => {
    throw Error('Нет связи с сервисом. Проверьте подключение и повторите попытку.')
  })
  if ((res.status === 401 || res.status === 403) && op === 'calendar' && p.public === false) {
    client.clear()
    location.replace('/')
    throw Error('Войдите снова')
  }
  if (res.status === 204) return undefined as T
  if (!res.headers.get('content-type')?.includes('application/json'))
    throw Error('Сервис недоступен')
  const data = await res.json()
  if (!res.ok) throw Error(data.error)
  return data
}
export function useApi<T>(op: Endpoint, p: Record<string, unknown> = {}, enabled = true) {
  const biz = op === 'calendar' && enabled ? (p as { biz: string }).biz : ''
  useEffect(() => {
    if (!biz) return
    const stream = new EventSource('/api/v2/' + streamPath.replace(':biz', encodeURIComponent(biz)))
    const refresh = () => void client.invalidateQueries({ queryKey: ['calendar', { biz }] })
    stream.onmessage = refresh
    stream.onopen = refresh
    return () => stream.close()
  }, [biz])
  return useQuery({
    queryKey: [op, p],
    queryFn: () => api<T>(op, p),
    enabled,
    refetchInterval: op === 'calendar' || op === 'details' ? 10000 : false,
  })
}
export async function save(op: Endpoint, p: Record<string, unknown>) {
  const result = await api(op, p)
  await client.invalidateQueries()
  return result
}
