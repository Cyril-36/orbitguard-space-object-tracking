import { useQuery } from '@tanstack/react-query'
import { satellitesApi } from '../services/api'

export function useSatelliteSummary() {
  return useQuery({
    queryKey: ['satellites', 'summary'],
    queryFn: () => satellitesApi.summary().then(r => r.data),
    staleTime: 60_000,
  })
}

export function useSatellites(page: number = 1) {
  return useQuery({
    queryKey: ['satellites', 'list', page],
    queryFn: () => satellitesApi.list({ page }).then(r => r.data),
    staleTime: 60_000,
  })
}
