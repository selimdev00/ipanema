import { useApi } from '../../shared/api'
export const demo = '11111111-1111-4111-8111-111111111111'
export const useSession = () =>
  useApi<{ phone?: string; businesses: { id: string; name: string }[] }>('me')
