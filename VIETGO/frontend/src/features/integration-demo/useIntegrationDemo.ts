import { useQuery } from '@tanstack/react-query'
import { getIntegrationDemoItems } from './service'

export function useIntegrationDemo() {
  return useQuery({
    queryKey: ['integration-demo'],
    queryFn: getIntegrationDemoItems,
    retry: false,
  })
}
