import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { orbitsApi } from '../services/api'

const STALE_TIME_MS = 60_000
const REFRESH_MS = 120_000
const MAX_BATCH_SIZE = 200

export function useBatchPositions(noradIds: number[], at?: string) {
  const uniqueIds = useMemo(
    () => Array.from(new Set(noradIds)).sort((a, b) => a - b).slice(0, MAX_BATCH_SIZE),
    [noradIds],
  )

  return useQuery({
    queryKey: ['orbitguard', 'batch-positions', uniqueIds.join(','), at ?? 'latest'],
    queryFn: () =>
      orbitsApi
        .batchPositions({ norad_ids: uniqueIds, ...(at ? { at } : {}) })
        .then(response => response.data),
    enabled: uniqueIds.length > 0,
    staleTime: STALE_TIME_MS,
    refetchInterval: REFRESH_MS,
    retry: 0,
  })
}
