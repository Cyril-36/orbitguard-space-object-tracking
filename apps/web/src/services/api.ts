import axios from 'axios'

const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || '/api/v1',
  timeout: 30000,
})

export interface Satellite {
  norad_id: number
  name: string
  object_type: string
  orbit_class: string
  country: string
}

export interface PaginatedResponse<T> {
  items: T[]
  total: number
  page: number
  per_page: number
  total_pages: number
}

export interface SatelliteSummary {
  total_objects: number
  by_type: Record<string, number>
  by_orbit_class: Record<string, number>
}

export const satellitesApi = {
  list: (params?: Record<string, string | number>) =>
    api.get<PaginatedResponse<Satellite>>('/satellites', { params }),
  summary: () =>
    api.get<SatelliteSummary>('/satellites/summary'),
  get: (noradId: number) =>
    api.get<Satellite>(`/satellites/${noradId}`),
}

export const healthApi = {
  check: () => api.get('/health'),
}

export default api
