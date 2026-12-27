import { QueryClient, useQuery } from '@tanstack/react-query'
export const client = new QueryClient({
  defaultOptions: { queries: { retry: false, staleTime: 5000 } },
})
export async function api<T = unknown>(
  op: string,
  p: unknown = {},
  key = crypto.randomUUID(),
): Promise<T> {
  const res = await fetch('/api/v1/' + op, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
    body: JSON.stringify(p),
  })
  if (!res.headers.get('content-type')?.includes('application/json'))
    throw Error('Сервис недоступен')
  const data = await res.json()
  if (!res.ok) throw Error(data.error)
  return data
}
export function useApi<T>(op: string, p: unknown = {}, enabled = true) {
  return useQuery({
    queryKey: [op, p],
    queryFn: () => api<T>(op, p),
    enabled,
    refetchInterval: op === 'calendar' || op === 'details' ? 10000 : false,
  })
}
export async function save(op: string, p: unknown) {
  const result = await api(op, p)
  await client.invalidateQueries()
  return result
}
