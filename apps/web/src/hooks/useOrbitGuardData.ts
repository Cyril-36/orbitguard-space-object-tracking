import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { buildOrbitGuardData } from '../lib/apiAdapter'
import { OG } from '../lib/mockData'
import type { OGData } from '../lib/mockData'
import { conjunctionsApi, orbitsApi, satellitesApi, weatherApi } from '../services/api'

const STALE_TIME_MS = 60_000
const REFRESH_MS = 120_000
const POSITION_SAMPLE_SIZE = 80

export interface OrbitGuardDataState {
  data: OGData
  source: 'api' | 'mock'
  isLoading: boolean
  isFetching: boolean
  error: unknown
}

export function useOrbitGuardData(): OrbitGuardDataState {
  const satellites = useQuery({
    queryKey: ['orbitguard', 'satellites'],
    queryFn: () => satellitesApi.list({ page: 1, per_page: 200 }).then(response => response.data),
    staleTime: STALE_TIME_MS,
    refetchInterval: REFRESH_MS,
    retry: 1,
  })

  const summary = useQuery({
    queryKey: ['orbitguard', 'satellite-summary'],
    queryFn: () => satellitesApi.summary().then(response => response.data),
    staleTime: STALE_TIME_MS,
    refetchInterval: REFRESH_MS,
    retry: 1,
  })

  const conjunctions = useQuery({
    queryKey: ['orbitguard', 'conjunctions'],
    queryFn: () => conjunctionsApi.list({ page: 1, per_page: 100 }).then(response => response.data),
    staleTime: STALE_TIME_MS,
    refetchInterval: REFRESH_MS,
    retry: 1,
  })

  const currentWeather = useQuery({
    queryKey: ['orbitguard', 'weather-current'],
    queryFn: () => weatherApi.current().then(response => response.data),
    staleTime: STALE_TIME_MS,
    refetchInterval: REFRESH_MS,
    retry: 1,
  })

  const weatherHistory = useQuery({
    queryKey: ['orbitguard', 'weather-history'],
    queryFn: () => weatherApi.history(24).then(response => response.data),
    staleTime: STALE_TIME_MS,
    refetchInterval: REFRESH_MS,
    retry: 1,
  })

  const positionIds = (satellites.data?.items ?? [])
    .filter(satellite => satellite.latest_tle_epoch)
    .slice(0, POSITION_SAMPLE_SIZE)
    .map(satellite => satellite.norad_id)

  const positions = useQuery({
    queryKey: ['orbitguard', 'positions', positionIds.join(',')],
    queryFn: async () => {
      const settled = await Promise.allSettled(
        positionIds.map(noradId => orbitsApi.position(noradId).then(response => response.data)),
      )

      return settled.flatMap(result => (result.status === 'fulfilled' ? [result.value] : []))
    },
    enabled: positionIds.length > 0,
    staleTime: STALE_TIME_MS,
    refetchInterval: REFRESH_MS,
    retry: 0,
  })

  const error =
    satellites.error ??
    summary.error ??
    conjunctions.error ??
    currentWeather.error ??
    weatherHistory.error

  const data = useMemo(() => {
    if (error || !satellites.data || satellites.data.items.length === 0) return OG

    return buildOrbitGuardData({
      satellites: satellites.data,
      satelliteSummary: summary.data ?? null,
      conjunctions: conjunctions.data ?? null,
      currentWeather: currentWeather.data ?? null,
      weatherHistory: weatherHistory.data ?? [],
      positions: positions.data ?? [],
    })
  }, [
    conjunctions.data,
    currentWeather.data,
    error,
    positions.data,
    satellites.data,
    summary.data,
    weatherHistory.data,
  ])

  const usingMock = Boolean(error || !satellites.data || satellites.data.items.length === 0)

  return {
    data,
    source: usingMock ? 'mock' : 'api',
    isLoading: satellites.isLoading,
    isFetching:
      satellites.isFetching ||
      summary.isFetching ||
      conjunctions.isFetching ||
      currentWeather.isFetching ||
      weatherHistory.isFetching ||
      positions.isFetching,
    error,
  }
}
