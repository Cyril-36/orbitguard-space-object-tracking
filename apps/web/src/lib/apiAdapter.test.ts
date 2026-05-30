import { describe, expect, it } from 'vitest'
import { buildOrbitGuardData } from './apiAdapter'
import type { BuildOrbitGuardDataInput } from './apiAdapter'
import type {
  Conjunction as ApiConjunction,
  PaginatedResponse,
  Satellite,
  SatelliteSummary,
} from '../services/api'

const page = <T>(items: T[], total = items.length): PaginatedResponse<T> => ({
  items,
  total,
  page: 1,
  per_page: 100,
  total_pages: Math.max(1, Math.ceil(total / 100)),
})

const satellite = (noradId: number, name = `SAT-${noradId}`): Satellite => ({
  norad_id: noradId,
  name,
  object_type: 'PAYLOAD',
  orbit_class: 'LEO',
  country: '',
  launch_date: null,
  rcs_size: 'UNKNOWN',
  latest_tle_epoch: null,
})

const satelliteSummary = (totalObjects = 2): SatelliteSummary => ({
  total_objects: totalObjects,
  by_type: { PAYLOAD: 2 },
  by_orbit_class: { LEO: 2 },
})

const conjunction = (overrides: Partial<ApiConjunction> = {}): ApiConjunction => ({
  id: 1,
  primary_norad_id: 25544,
  secondary_norad_id: 90001,
  primary_name: 'ISS (ZARYA)',
  secondary_name: 'SAMPLE DEBRIS',
  tca: '2008-09-20T12:26:12Z',
  miss_distance_km: 0.42,
  relative_velocity_km_s: 7.61,
  risk_score: 0.5,
  risk_level: 'MEDIUM',
  source: 'computed',
  computed_at: '2026-05-30T07:00:00Z',
  ...overrides,
})

const input = (overrides: Partial<BuildOrbitGuardDataInput> = {}): BuildOrbitGuardDataInput => ({
  satellites: page([satellite(25544, 'ISS (ZARYA)'), satellite(90001, 'SAMPLE DEBRIS')]),
  satelliteSummary: satelliteSummary(),
  conjunctions: null,
  currentWeather: null,
  weatherHistory: [],
  positions: [],
  ...overrides,
})

describe('buildOrbitGuardData', () => {
  it('uses API totals for conjunction counts and keeps seeded historical trends visible', () => {
    const data = buildOrbitGuardData(
      input({
        satelliteSummary: satelliteSummary(10_000),
        conjunctions: page([conjunction()], 250),
      }),
    )

    expect(data.counts.tracked).toBe(10_000)
    expect(data.counts.activeConj).toBe(250)
    expect(data.conjTrend.reduce((sum, point) => sum + point.total, 0)).toBe(1)
  })

  it('does not fabricate object risk or scale loaded risk distribution by catalog totals', () => {
    const data = buildOrbitGuardData(
      input({
        satelliteSummary: satelliteSummary(10_000),
        conjunctions: page([], 0),
      }),
    )

    expect(data.objects.map(object => object.risk)).toEqual([0, 0])
    expect(data.riskDist.reduce((sum, row) => sum + row.count, 0)).toBe(2)
    expect(data.riskDist.find(row => row.level === 'LOW')?.count).toBe(2)
    expect(data.riskDist.find(row => row.level === 'HIGH')?.count).toBe(0)
  })

  it('uses neutral unknown values instead of mock coordinates or fake probability', () => {
    const data = buildOrbitGuardData(
      input({
        satellites: page([satellite(25544, 'ISS (ZARYA)')]),
        satelliteSummary: satelliteSummary(1),
        conjunctions: page([conjunction()]),
      }),
    )

    expect(data.objects[0]).toMatchObject({
      country: 'UNKNOWN',
      operator: '—',
      lat: 0,
      lon: 0,
      alt: 0,
      vel: 0,
      incl: 0,
    })
    expect(data.conjunctions[0].pc).toBe(0)
  })
})
