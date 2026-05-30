import { OG } from './mockData'
import type {
  Conjunction as UIConjunction,
  ConjTrendPoint,
  OGCounts,
  OGData,
  OrbitBreakdownEntry,
  RiskDistEntry,
  RiskLevel,
  SpaceObject,
  SpaceWeather as UISpaceWeather,
} from './mockData'
import type {
  Conjunction as ApiConjunction,
  PaginatedResponse,
  Position,
  Satellite,
  SatelliteSummary,
  Weather,
} from '../services/api'

type SatellitePage = PaginatedResponse<Satellite>
type ConjunctionPage = PaginatedResponse<ApiConjunction>
const TYPE_LABELS: Record<string, SpaceObject['type']> = {
  PAYLOAD: 'Payload',
  ROCKET_BODY: 'Rocket Body',
  DEBRIS: 'Debris',
  UNKNOWN: 'Unknown',
}

function riskLevel(score: number): RiskLevel {
  if (score >= 0.75) return 'CRITICAL'
  if (score >= 0.5) return 'HIGH'
  if (score >= 0.25) return 'MEDIUM'
  return 'LOW'
}

function numberFromDate(value: string | null | undefined, fallback: number): number {
  if (!value) return fallback
  const parsed = Date.parse(value)
  return Number.isFinite(parsed) ? parsed : fallback
}

function objectFromSatellite(satellite: Satellite, position?: Position): SpaceObject {
  const type = TYPE_LABELS[satellite.object_type] ?? 'Unknown'

  return {
    id: satellite.norad_id,
    norad: satellite.norad_id,
    name: satellite.name,
    type,
    orbit: satellite.orbit_class,
    country: satellite.country || 'UNKNOWN',
    operator: '—',
    lat: position?.latitude_deg ?? 0,
    lon: position?.longitude_deg ?? 0,
    alt: position?.altitude_km ?? 0,
    vel: position?.velocity_km_s ?? 0,
    incl: 0,
    risk: 0,
    anomaly: false,
    launched: satellite.launch_date ? Number(satellite.launch_date.slice(0, 4)) : 0,
    epoch: numberFromDate(satellite.latest_tle_epoch, 0),
  }
}

function objectFromConjunctionParticipant(noradId: number, name: string): SpaceObject {
  return {
    id: noradId,
    norad: noradId,
    name: name || `NORAD ${noradId}`,
    type: 'Unknown',
    orbit: 'UNKNOWN',
    country: 'UNKNOWN',
    operator: '—',
    lat: 0,
    lon: 0,
    alt: 0,
    vel: 0,
    incl: 0,
    risk: 0,
    anomaly: false,
    launched: 0,
    epoch: 0,
  }
}

function weatherFromApi(current: Weather | null, history: Weather[]): UISpaceWeather {
  if (!current) return OG.spaceWeather

  const kpSeries = history
    .slice(0, 8)
    .map(row => row.kp_index ?? 0)
    .reverse()

  return {
    f107: current.f10_7_flux ?? OG.spaceWeather.f107,
    kp: current.kp_index ?? OG.spaceWeather.kp,
    kpSeries: kpSeries.length > 0 ? kpSeries : OG.spaceWeather.kpSeries,
    stormLevel: current.storm_level || OG.spaceWeather.stormLevel,
    solarWind: OG.spaceWeather.solarWind,
    bz: OG.spaceWeather.bz,
  }
}

function conjunctionFromApi(
  conjunction: ApiConjunction,
  primary: SpaceObject,
  secondary: SpaceObject,
): UIConjunction {
  return {
    id: `CONJ-${conjunction.id}`,
    primary,
    secondary,
    score: conjunction.risk_score,
    level: conjunction.risk_level,
    missKm: conjunction.miss_distance_km,
    relVel: conjunction.relative_velocity_km_s,
    tca: numberFromDate(conjunction.tca, Date.now()),
    pc: 0,
    orbit: primary.orbit,
    screened: conjunction.source === 'computed',
  }
}

function countsFrom(
  summary: SatelliteSummary | null,
  objects: SpaceObject[],
  conjunctions: UIConjunction[],
  conjunctionTotal?: number,
): OGCounts {
  const payloads = objects.filter(object => object.type === 'Payload').length
  const debris = objects.filter(object => object.type === 'Debris').length
  const rocketBodies = objects.filter(object => object.type === 'Rocket Body').length

  return {
    tracked: summary?.total_objects ?? objects.length,
    payloads: summary?.by_type.PAYLOAD ?? payloads,
    debris: summary?.by_type.DEBRIS ?? debris,
    rocketBodies: summary?.by_type.ROCKET_BODY ?? rocketBodies,
    activeConj: conjunctionTotal ?? conjunctions.length,
    criticalConj: conjunctions.filter(conjunction => conjunction.level === 'CRITICAL').length,
    highConj: conjunctions.filter(conjunction => conjunction.level === 'HIGH').length,
  }
}

function riskDistFrom(objects: SpaceObject[]): RiskDistEntry[] {
  const distribution: Record<RiskLevel, number> = {
    LOW: 0,
    MEDIUM: 0,
    HIGH: 0,
    CRITICAL: 0,
  }

  objects.forEach(object => {
    distribution[riskLevel(object.risk)] += 1
  })

  return (Object.entries(distribution) as [RiskLevel, number][]).map(([level, count]) => ({
    level,
    count,
  }))
}

function orbitBreakdownFrom(
  summary: SatelliteSummary | null,
  objects: SpaceObject[],
): OrbitBreakdownEntry[] {
  if (summary) {
    return Object.entries(summary.by_orbit_class).map(([orbit, count]) => ({ orbit, count }))
  }

  const counts = new Map<string, number>()
  objects.forEach(object => {
    counts.set(object.orbit, (counts.get(object.orbit) ?? 0) + 1)
  })

  return Array.from(counts, ([orbit, count]) => ({ orbit, count }))
}

function conjTrendFrom(conjunctions: UIConjunction[], useFallbackTrend: boolean): ConjTrendPoint[] {
  if (conjunctions.length === 0 && useFallbackTrend) return OG.conjTrend
  const now = Date.now()
  const windowStart = now - 14 * 86_400_000
  const windowEnd = now + 16 * 86_400_000
  const hasCurrentWindowRows = conjunctions.some(
    conjunction => conjunction.tca >= windowStart && conjunction.tca < windowEnd,
  )
  const anchor = hasCurrentWindowRows
    ? now
    : Math.max(...conjunctions.map(conjunction => conjunction.tca))

  return Array.from({ length: 30 }, (_, day) => {
    const dayStart = anchor + (day - 14) * 86_400_000
    const dayEnd = dayStart + 86_400_000
    const rows = conjunctions.filter(
      conjunction => conjunction.tca >= dayStart && conjunction.tca < dayEnd,
    )

    return {
      day,
      total: rows.length,
      high: rows.filter(conjunction => conjunction.level === 'HIGH').length,
      critical: rows.filter(conjunction => conjunction.level === 'CRITICAL').length,
    }
  })
}

export interface BuildOrbitGuardDataInput {
  satellites: SatellitePage | null
  satelliteSummary: SatelliteSummary | null
  conjunctions: ConjunctionPage | null
  currentWeather: Weather | null
  weatherHistory: Weather[]
  positions?: Position[]
}

export function buildOrbitGuardData(input: BuildOrbitGuardDataInput): OGData {
  if (!input.satellites || input.satellites.items.length === 0) return OG

  const positionsByNorad = new Map((input.positions ?? []).map(position => [position.norad_id, position]))
  const objects: SpaceObject[] = input.satellites.items.map(satellite =>
    objectFromSatellite(satellite, positionsByNorad.get(satellite.norad_id)),
  )
  const objectsByNorad = new Map(objects.map(object => [object.norad, object]))

  const getParticipant = (noradId: number, name: string): SpaceObject => {
    const existing = objectsByNorad.get(noradId)
    if (existing) return existing

    const object = objectFromConjunctionParticipant(noradId, name)
    objectsByNorad.set(noradId, object)
    return object
  }

  const hasApiConjunctions = input.conjunctions !== null && input.conjunctions.items.length > 0
  const apiConjunctions = (input.conjunctions?.items ?? [])
    .map(row => conjunctionFromApi(
      row,
      getParticipant(row.primary_norad_id, row.primary_name),
      getParticipant(row.secondary_norad_id, row.secondary_name),
    ))
    .sort((left, right) => right.score - left.score)
  const displayedConjunctions = hasApiConjunctions ? apiConjunctions : OG.conjunctions
  if (hasApiConjunctions) {
    apiConjunctions.forEach(conjunction => {
      conjunction.primary.risk = Math.max(conjunction.primary.risk, conjunction.score)
      conjunction.secondary.risk = Math.max(conjunction.secondary.risk, conjunction.score)
    })
  }

  const counts = countsFrom(
    input.satelliteSummary,
    objects,
    displayedConjunctions,
    hasApiConjunctions ? input.conjunctions?.total : undefined,
  )
  const total = counts.tracked || objects.length

  return {
    ...OG,
    TOTAL: total,
    objects,
    conjunctions: displayedConjunctions,
    spaceWeather: weatherFromApi(input.currentWeather, input.weatherHistory),
    counts,
    riskDist: riskDistFrom(objects),
    orbitBreakdown: orbitBreakdownFrom(input.satelliteSummary, objects),
    conjTrend: conjTrendFrom(displayedConjunctions, !hasApiConjunctions),
    riskLevel,
  }
}
