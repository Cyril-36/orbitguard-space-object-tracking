# OrbitGuard Workstream A — Live API Frontend Wiring Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Wire the polished React dashboard to the FastAPI backend while preserving the existing mock-data fallback so the demo remains usable when the API is unreachable or empty.

**Architecture:** Keep `apps/web/src/lib/mockData.ts` as the stable UI data shape and add an API-backed adapter that converts FastAPI responses into that shape. The App owns one `OGData` value from a TanStack Query-powered hook, passes it to screens/components, and falls back to the existing `OG` object on API errors or empty responses. Backend seeding stays in the worker path: `make seed` fetches CelesTrak or bundled fallback TLEs and computes conjunctions.

**Tech Stack:** React 18, Vite, TypeScript strict, TanStack Query, axios, FastAPI, SQLModel, existing `make seed`, pytest, pnpm build.

---

## Conventions

- Every implementer prompt for this plan must explicitly say: `Use superpowers:subagent-driven-development for the workflow and superpowers:test-driven-development for code changes. Follow the repo handoff conventions in docs/HANDOFF.md.`
- Run backend tools through `uv run`; run frontend checks from `apps/web` with `pnpm build`.
- Keep the existing design intact. This workstream changes data plumbing, not layout or visual language.
- Preserve mock fallback. Empty API responses and request failures must render a populated demo using `OG`.
- Do not introduce CesiumJS in this workstream. The existing canvas globe remains the visual until a later optional globe swap.
- Keep API enum casing clear: backend uses `PAYLOAD`, `ROCKET_BODY`, `DEBRIS`; UI uses `Payload`, `Rocket Body`, `Debris`.
- Prefer one small adapter over touching every display calculation.

## File Structure

- `apps/web/src/services/api.ts` — expand typed API methods for satellites, conjunctions, weather, and orbits.
- `apps/web/src/lib/apiAdapter.ts` — new adapter from backend DTOs to `OGData`, `SpaceObject`, `Conjunction`, and `SpaceWeather`.
- `apps/web/src/hooks/useOrbitGuardData.ts` — new aggregate TanStack Query hook with mock fallback.
- `apps/web/src/main.tsx` — add `QueryClientProvider`.
- `apps/web/src/App.tsx` — read live data hook once and pass `data` through nav/search/screens.
- `apps/web/src/screens/*.tsx` and `apps/web/src/components/Globe.tsx` — accept `data?: OGData` prop, default to `OG`, and replace direct `OG` reads where the parent passes live data.
- Backend files only if verification exposes a small blocker; otherwise Workstream 0 already added `make seed`.

---

## Task 1: Expand typed frontend API client

**Files:**
- Modify: `apps/web/src/services/api.ts`

- [ ] **Step 1: Replace `api.ts` with complete typed DTO methods**

Use this structure:

```ts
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

export const satellitesApi = {
  list: (params?: Record<string, string | number>) =>
    api.get<PaginatedResponse<Satellite>>('/satellites', { params }),
  summary: () => api.get<SatelliteSummary>('/satellites/summary'),
  get: (noradId: number) => api.get<Satellite>(`/satellites/${noradId}`),
}

export const conjunctionsApi = {
  list: (params?: Record<string, string | number>) =>
    api.get<PaginatedResponse<Conjunction>>('/conjunctions', { params }),
  get: (id: number | string) => api.get<Conjunction>(`/conjunctions/${id}`),
}

export const weatherApi = {
  current: () => api.get<Weather | null>('/weather/current'),
  history: (limit = 100) => api.get<Weather[]>('/weather/history', { params: { limit } }),
}

export const orbitsApi = {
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
```

- [ ] **Step 2: Verify frontend still type-checks**

Run:

```bash
cd apps/web && pnpm build
```

Expected: PASS. No UI code should use the new methods yet.

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/services/api.ts
git commit -m "feat(web): expand typed OrbitGuard API client"
```

---

## Task 2: Add API-to-UI data adapter with mock fallback shape

**Files:**
- Create: `apps/web/src/lib/apiAdapter.ts`

- [ ] **Step 1: Create the adapter**

Create `apps/web/src/lib/apiAdapter.ts`:

```ts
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
  UNKNOWN: 'Payload',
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

function objectFromSatellite(sat: Satellite, index: number, position?: Position): SpaceObject {
  const fallback = OG.objects[index % OG.objects.length]
  const riskSeed = ((sat.norad_id * 9301 + 49297) % 233280) / 233280
  const type = TYPE_LABELS[sat.object_type] ?? 'Payload'
  return {
    id: sat.norad_id,
    norad: sat.norad_id,
    name: sat.name,
    type,
    orbit: sat.orbit_class,
    country: sat.country || fallback.country,
    operator: fallback.operator,
    lat: position?.latitude_deg ?? fallback.lat,
    lon: position?.longitude_deg ?? fallback.lon,
    alt: position?.altitude_km ?? fallback.alt,
    vel: position?.velocity_km_s ?? fallback.vel,
    incl: fallback.incl,
    risk: Math.max(0.02, Math.min(0.98, riskSeed * 0.65)),
    anomaly: false,
    launched: sat.launch_date ? Number(sat.launch_date.slice(0, 4)) : fallback.launched,
    epoch: numberFromDate(sat.latest_tle_epoch, fallback.epoch),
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
  conj: ApiConjunction,
  objectsByNorad: Map<number, SpaceObject>,
): UIConjunction | null {
  const primary = objectsByNorad.get(conj.primary_norad_id)
  const secondary = objectsByNorad.get(conj.secondary_norad_id)
  if (!primary || !secondary) return null
  const score = conj.risk_score
  return {
    id: `CONJ-${conj.id}`,
    primary,
    secondary,
    score,
    level: conj.risk_level,
    missKm: conj.miss_distance_km,
    relVel: conj.relative_velocity_km_s,
    tca: numberFromDate(conj.tca, Date.now()),
    pc: score * 1e-3,
    orbit: primary.orbit,
    screened: conj.source === 'computed',
  }
}

function countsFrom(
  summary: SatelliteSummary | null,
  objects: SpaceObject[],
  conjunctions: UIConjunction[],
): OGCounts {
  const payloads = objects.filter(o => o.type === 'Payload').length
  const debris = objects.filter(o => o.type === 'Debris').length
  const rocketBodies = objects.filter(o => o.type === 'Rocket Body').length
  return {
    tracked: summary?.total_objects ?? objects.length,
    payloads: summary?.by_type?.PAYLOAD ?? payloads,
    debris: summary?.by_type?.DEBRIS ?? debris,
    rocketBodies: summary?.by_type?.ROCKET_BODY ?? rocketBodies,
    activeConj: conjunctions.length,
    criticalConj: conjunctions.filter(c => c.level === 'CRITICAL').length,
    highConj: conjunctions.filter(c => c.level === 'HIGH').length,
  }
}

function riskDistFrom(objects: SpaceObject[], total: number): RiskDistEntry[] {
  const dist: Record<RiskLevel, number> = { LOW: 0, MEDIUM: 0, HIGH: 0, CRITICAL: 0 }
  objects.forEach(o => { dist[riskLevel(o.risk)] += 1 })
  const scale = objects.length > 0 ? total / objects.length : 1
  return (Object.entries(dist) as [RiskLevel, number][]).map(([level, count]) => ({
    level,
    count: Math.round(count * scale),
  }))
}

function orbitBreakdownFrom(summary: SatelliteSummary | null, objects: SpaceObject[]): OrbitBreakdownEntry[] {
  if (summary) {
    return Object.entries(summary.by_orbit_class).map(([orbit, count]) => ({ orbit, count }))
  }
  const counts = new Map<string, number>()
  objects.forEach(o => counts.set(o.orbit, (counts.get(o.orbit) ?? 0) + 1))
  return Array.from(counts, ([orbit, count]) => ({ orbit, count }))
}

function conjTrendFrom(conjunctions: UIConjunction[]): ConjTrendPoint[] {
  if (conjunctions.length === 0) return OG.conjTrend
  return Array.from({ length: 30 }, (_, day) => {
    const dayStart = Date.now() + (day - 14) * 86400_000
    const dayEnd = dayStart + 86400_000
    const rows = conjunctions.filter(c => c.tca >= dayStart && c.tca < dayEnd)
    return {
      day,
      total: rows.length,
      high: rows.filter(c => c.level === 'HIGH').length,
      critical: rows.filter(c => c.level === 'CRITICAL').length,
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

  const positionsByNorad = new Map((input.positions ?? []).map(p => [p.norad_id, p]))
  const objects = input.satellites.items.map((sat, index) =>
    objectFromSatellite(sat, index, positionsByNorad.get(sat.norad_id)),
  )
  const objectsByNorad = new Map(objects.map(o => [o.norad, o]))
  const conjunctions = (input.conjunctions?.items ?? [])
    .map(row => conjunctionFromApi(row, objectsByNorad))
    .filter((row): row is UIConjunction => row !== null)
    .sort((a, b) => b.score - a.score)

  const counts = countsFrom(input.satelliteSummary, objects, conjunctions)
  const total = counts.tracked || objects.length

  return {
    ...OG,
    TOTAL: total,
    objects,
    conjunctions: conjunctions.length > 0 ? conjunctions : OG.conjunctions,
    spaceWeather: weatherFromApi(input.currentWeather, input.weatherHistory),
    counts,
    riskDist: riskDistFrom(objects, total),
    orbitBreakdown: orbitBreakdownFrom(input.satelliteSummary, objects),
    conjTrend: conjTrendFrom(conjunctions),
    riskLevel,
  }
}
```

- [ ] **Step 2: Run TypeScript build**

Run:

```bash
cd apps/web && pnpm build
```

Expected: PASS.

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/lib/apiAdapter.ts
git commit -m "feat(web): adapt API payloads into dashboard data"
```

---

## Task 3: Add aggregate live-data hook and QueryClient provider

**Files:**
- Create: `apps/web/src/hooks/useOrbitGuardData.ts`
- Modify: `apps/web/src/main.tsx`

- [ ] **Step 1: Create aggregate hook**

Create `apps/web/src/hooks/useOrbitGuardData.ts`:

```ts
import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { OG } from '../lib/mockData'
import type { OGData } from '../lib/mockData'
import { buildOrbitGuardData } from '../lib/apiAdapter'
import { conjunctionsApi, orbitsApi, satellitesApi, weatherApi } from '../services/api'

const STALE_TIME_MS = 60_000
const REFRESH_MS = 120_000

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
    queryFn: () => satellitesApi.list({ page: 1, per_page: 200 }).then(r => r.data),
    staleTime: STALE_TIME_MS,
    refetchInterval: REFRESH_MS,
    retry: 1,
  })

  const summary = useQuery({
    queryKey: ['orbitguard', 'satellite-summary'],
    queryFn: () => satellitesApi.summary().then(r => r.data),
    staleTime: STALE_TIME_MS,
    refetchInterval: REFRESH_MS,
    retry: 1,
  })

  const conjunctions = useQuery({
    queryKey: ['orbitguard', 'conjunctions'],
    queryFn: () => conjunctionsApi.list({ page: 1, per_page: 100 }).then(r => r.data),
    staleTime: STALE_TIME_MS,
    refetchInterval: REFRESH_MS,
    retry: 1,
  })

  const currentWeather = useQuery({
    queryKey: ['orbitguard', 'weather-current'],
    queryFn: () => weatherApi.current().then(r => r.data),
    staleTime: STALE_TIME_MS,
    refetchInterval: REFRESH_MS,
    retry: 1,
  })

  const weatherHistory = useQuery({
    queryKey: ['orbitguard', 'weather-history'],
    queryFn: () => weatherApi.history(24).then(r => r.data),
    staleTime: STALE_TIME_MS,
    refetchInterval: REFRESH_MS,
    retry: 1,
  })

  const positionIds = (satellites.data?.items ?? []).slice(0, 80).map(row => row.norad_id)
  const positions = useQuery({
    queryKey: ['orbitguard', 'positions', positionIds.join(',')],
    queryFn: async () => {
      const settled = await Promise.allSettled(positionIds.map(id => orbitsApi.position(id).then(r => r.data)))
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

  return {
    data,
    source: error || !satellites.data || satellites.data.items.length === 0 ? 'mock' : 'api',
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
```

- [ ] **Step 2: Wrap app with QueryClientProvider**

In `apps/web/src/main.tsx`, replace the file with:

```tsx
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import App from './App'
import './index.css'
import './styles/tokens.css'
import './styles/components.css'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
    },
  },
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </StrictMode>,
)
```

- [ ] **Step 3: Verify build**

Run:

```bash
cd apps/web && pnpm build
```

Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/hooks/useOrbitGuardData.ts apps/web/src/main.tsx
git commit -m "feat(web): add live OrbitGuard data hook"
```

---

## Task 4: Thread live data through App, search, screens, and globe

**Files:**
- Modify: `apps/web/src/App.tsx`
- Modify: `apps/web/src/components/Globe.tsx`
- Modify: `apps/web/src/screens/Dashboard.tsx`
- Modify: `apps/web/src/screens/GlobeScreen.tsx`
- Modify: `apps/web/src/screens/SatelliteCatalog.tsx`
- Modify: `apps/web/src/screens/SatelliteDetail.tsx`
- Modify: `apps/web/src/screens/ConjunctionsList.tsx`
- Modify: `apps/web/src/screens/ConjunctionDetail.tsx`
- Optional small display update: `apps/web/src/screens/Settings.tsx`

- [ ] **Step 1: Add `data` props with safe defaults**

For every screen/component that currently imports `OG`, keep `import { OG } ...` but add:

```ts
import type { OGData } from '../lib/mockData'
```

Then add `data?: OGData` to props and use:

```ts
const O = data ?? OG
const f = O.fmt
```

Replace screen-local `OG.` reads with `O.` reads. Keep `riskColor` imports unchanged.

For `apps/web/src/components/Globe.tsx`, add `data?: OGData` to `GlobeProps`, change `buildPool()` to accept `data: OGData`, and rebuild the pool when `props.data` changes:

```ts
function buildPool(data: OGData): OrbitalEntry[] {
  const seen = new Set<number>()
  const pool: SpaceObject[] = []
  const add = (o: SpaceObject | null | undefined) => {
    if (o && !seen.has(o.id)) { seen.add(o.id); pool.push(o) }
  }
  data.conjunctions.slice(0, 20).forEach(c => { add(c.primary); add(c.secondary) })
  data.objects.forEach(add)
  return pool.slice(0, 300).map(o => {
    const altDisp = 1.08 + 0.86 * (1 - Math.exp(-o.alt / 9000))
    return {
      ref: o,
      inc: (o.incl || 45) * DEG,
      raan: ((o.norad * 47) % 360) * DEG,
      phase: ((o.norad * 113) % 360) * DEG,
      r: altDisp,
      speed: 1 / Math.pow(altDisp, 1.5),
      type: o.type,
      orbit: o.orbit,
      risk: o.risk,
    }
  })
}
```

Inside `Globe`, initialize:

```ts
const data = props.data ?? OG
```

and update the pool effect:

```ts
useEffect(() => {
  poolRef.current = buildPool(data)
}, [data])

if (!poolRef.current) poolRef.current = buildPool(data)
```

- [ ] **Step 2: Update App to use the hook**

In `apps/web/src/App.tsx`, import:

```ts
import { useOrbitGuardData } from './hooks/useOrbitGuardData'
```

Inside `App`, before `const f = ...`, add:

```ts
const live = useOrbitGuardData()
const data = live.data
```

Then replace app-shell `OG.` reads with `data.` reads:

```ts
const f = data.fmt
const [alerts, setAlerts] = useState(data.counts.criticalConj)
const sw = data.spaceWeather
```

For search, change `GlobalSearchProps` to:

```ts
interface GlobalSearchProps {
  data: OGData
  onPick: NavFn
}
```

and replace `OG.objects`/`OG.riskLevel` inside search with `data.objects`/`data.riskLevel`.

When rendering `GlobalSearch`, pass `data={data}`.

For view routing, pass `data={data}` to Dashboard, GlobeScreen, SatelliteCatalog, SatelliteDetail, ConjunctionsList, and ConjunctionDetail:

```tsx
if (screen === 'dashboard') view = <Dashboard data={data} nav={nav} onRunScreening={runScreening} />
else if (screen === 'globe') view = <GlobeScreen data={data} nav={nav} focusConj={focusConj} />
else if (screen === 'satellites') view = <SatelliteCatalog data={data} nav={nav} />
else if (screen === 'satellite') view = <SatelliteDetail data={data} obj={(param as SpaceObject) ?? data.objects[0]} nav={nav} />
else if (screen === 'conjunctions') view = <ConjunctionsList data={data} nav={nav} onRunScreening={runScreening} />
else if (screen === 'conjunction') view = <ConjunctionDetail data={data} conj={(param as Conjunction) ?? null} nav={nav} />
```

Update simulated alert source:

```ts
const c = data.conjunctions[Math.floor(Math.random() * data.conjunctions.length)]
if (!c) return
```

If there is a small header/status chip area, show `live.source === 'api' ? 'Live API' : 'Mock fallback'` using existing chip styling; do not add explanatory text blocks.

- [ ] **Step 3: Verify build and smoke fallback**

Run:

```bash
cd apps/web && pnpm build
```

Expected: PASS.

Run the frontend with no API running:

```bash
cd apps/web && pnpm dev -- --host 127.0.0.1
```

Open the local app and confirm Overview, Satellites, Conjunctions, and Globe still render with mock data.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/App.tsx apps/web/src/components/Globe.tsx apps/web/src/screens/Dashboard.tsx apps/web/src/screens/GlobeScreen.tsx apps/web/src/screens/SatelliteCatalog.tsx apps/web/src/screens/SatelliteDetail.tsx apps/web/src/screens/ConjunctionsList.tsx apps/web/src/screens/ConjunctionDetail.tsx apps/web/src/screens/Settings.tsx
git commit -m "feat(web): render dashboard from live data seam"
```

---

## Task 5: End-to-end live API verification and polish

**Files:**
- Modify only files needed to fix verification issues from Task 4.
- Likely candidates: `apps/web/src/lib/apiAdapter.ts`, `apps/web/src/hooks/useOrbitGuardData.ts`, `apps/web/src/App.tsx`.

- [ ] **Step 1: Seed backend offline**

Run:

```bash
uv sync --all-packages
make seed
```

Expected:
- TLE fetch succeeds live or falls back to bundled sample.
- Conjunction computation prints `stored <n>`.
- No traceback.

- [ ] **Step 2: Start API and verify endpoints return data**

Run:

```bash
make dev-api
```

In another shell, run:

```bash
curl -s http://localhost:8000/api/v1/health/ready
curl -s http://localhost:8000/api/v1/satellites/summary
curl -s 'http://localhost:8000/api/v1/satellites?page=1&per_page=5'
curl -s 'http://localhost:8000/api/v1/conjunctions?page=1&per_page=5'
curl -s http://localhost:8000/api/v1/weather/current
```

Expected:
- Health ready returns `{"status":"ready",...}`.
- Satellite summary has `total_objects > 0`.
- Satellite list has non-empty `items`.
- Conjunctions may be empty if the sample catalog does not produce close approaches; UI must still show mock fallback conjunctions.
- Weather may be `null` if NOAA is unreachable; UI must still show mock weather.

- [ ] **Step 3: Run frontend against API**

Run:

```bash
cd apps/web && VITE_API_BASE_URL=http://localhost:8000/api/v1 pnpm dev -- --host 127.0.0.1
```

Open the local app. Verify:
- Header/search uses the seeded satellite objects when the API is reachable.
- Satellites catalog shows API object names/NORAD IDs.
- Dashboard counts reflect API summary.
- If API conjunctions/weather are empty, the corresponding panels remain populated by mock fallback instead of breaking.
- Globe renders nonblank with live object pool.

- [ ] **Step 4: Run final gates**

Run:

```bash
(cd apps/web && pnpm build)
uv run pytest -q
make lint
```

Expected: all pass.

- [ ] **Step 5: Commit verification polish**

If code changed during verification:

```bash
git add <changed-files>
git commit -m "fix(web): polish live API fallback wiring"
```

If no code changed, do not create an empty commit.

---

## Self-Review

- Spec coverage: Workstream A requests offline seed, typed API methods, TanStack Query hooks, live wiring for Dashboard/Satellites/Conjunctions/Settings, loading/error fallback, and build/manual API verification. Tasks 1-5 cover those requirements. CesiumJS is intentionally excluded as optional follow-up.
- Placeholder scan: no `TBD`, `TODO`, or unspecified implementation steps remain. Task 5 has explicit commands and expected results.
- Type consistency: frontend adapter consumes DTO names from `services/api.ts` and emits the existing `OGData` shape from `mockData.ts`; screen props all use `OGData` consistently.
