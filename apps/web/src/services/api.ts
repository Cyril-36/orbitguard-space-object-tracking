import axios from 'axios'

const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || '/api/v1',
  timeout: 30000,
})

export type ObjectTypeDto = 'PAYLOAD' | 'ROCKET_BODY' | 'DEBRIS' | 'UNKNOWN'
export type OrbitClassDto = 'LEO' | 'MEO' | 'GEO' | 'HEO' | 'SSO'
export type RiskLevelDto = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'

export interface Satellite {
  norad_id: number
  name: string
  object_type: ObjectTypeDto
  orbit_class: OrbitClassDto
  country: string
  launch_date: string | null
  rcs_size: string
  latest_tle_epoch: string | null
}

export interface SatelliteSummary {
  total_objects: number
  by_type: Record<string, number>
  by_orbit_class: Record<string, number>
}

export interface Conjunction {
  id: number
  primary_norad_id: number
  secondary_norad_id: number
  primary_name: string
  secondary_name: string
  tca: string
  miss_distance_km: number
  relative_velocity_km_s: number
  risk_score: number
  risk_level: RiskLevelDto
  source: string
  computed_at: string
}

export interface Weather {
  timestamp: string
  f10_7_flux: number | null
  kp_index: number | null
  ap_index: number | null
  storm_level: string
}

export interface Position {
  norad_id: number
  name: string
  timestamp: string
  latitude_deg: number
  longitude_deg: number
  altitude_km: number
  velocity_km_s: number
  tle_epoch: string
  tle_age_hours: number
  tle_staleness_warning: boolean
}

export interface BatchPositionRequest {
  norad_ids: number[]
  at?: string
}

export interface BatchPositionError {
  norad_id: number
  status_code: number
  detail: string
}

export interface BatchPositionResponse {
  positions: Position[]
  errors: BatchPositionError[]
}

export interface TrajectoryPoint {
  timestamp: string
  latitude_deg: number
  longitude_deg: number
  altitude_km: number
}

export interface Trajectory {
  norad_id: number
  name: string
  points: TrajectoryPoint[]
  step_seconds: number
  tle_epoch: string
}

export interface PaginatedResponse<T> {
  items: T[]
  total: number
  page: number
  per_page: number
  total_pages: number
}

type QueryParams = Record<string, string | number>

export const satellitesApi = {
  list: (params?: QueryParams) =>
    api.get<PaginatedResponse<Satellite>>('/satellites', { params }),
  summary: () => api.get<SatelliteSummary>('/satellites/summary'),
  get: (noradId: number) => api.get<Satellite>(`/satellites/${noradId}`),
}

export const conjunctionsApi = {
  list: (params?: QueryParams) =>
    api.get<PaginatedResponse<Conjunction>>('/conjunctions', { params }),
  get: (id: number | string) => api.get<Conjunction>(`/conjunctions/${id}`),
}

export const weatherApi = {
  current: () => api.get<Weather | null>('/weather/current'),
  history: (limit = 100) => api.get<Weather[]>('/weather/history', { params: { limit } }),
}

export const orbitsApi = {
  batchPositions: (payload: BatchPositionRequest) =>
    api.post<BatchPositionResponse>('/orbits/positions', payload),
  position: (noradId: number, at?: string) =>
    api.get<Position>(`/orbits/${noradId}/position`, { params: at ? { at } : undefined }),
  trajectory: (noradId: number, start: string, end: string, stepSeconds = 300) =>
    api.get<Trajectory>(`/orbits/${noradId}/trajectory`, {
      params: { start, end, step_seconds: stepSeconds },
    }),
}

export const healthApi = {
  check: () => api.get('/health'),
  ready: () => api.get('/health/ready'),
}

export default api
