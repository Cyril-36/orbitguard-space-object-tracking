/* OrbitGuard — Mock data layer (TypeScript module port of data.jsx) */

export type RiskLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export interface SpaceObject {
  id: number;
  norad: number;
  name: string;
  type: 'Payload' | 'Rocket Body' | 'Debris' | 'Unknown';
  orbit: 'LEO' | 'MEO' | 'GEO' | 'HEO' | 'SSO' | 'UNKNOWN';
  country: string;
  operator: string;
  lat: number;
  lon: number;
  alt: number;
  vel: number;
  incl: number;
  risk: number;
  anomaly: boolean;
  launched: number;
  epoch: number;
}

export interface Factor {
  name: string;
  detail: string;
  contrib: number;
}

export interface SensitivityPoint {
  x: number;
  v: number;
}

export interface Conjunction {
  id: string;
  primary: SpaceObject;
  secondary: SpaceObject;
  score: number;
  level: RiskLevel;
  missKm: number;
  relVel: number;
  tca: number;
  pc: number;
  orbit: string;
  screened: boolean;
}

export interface SpaceWeather {
  f107: number;
  kp: number;
  kpSeries: number[];
  stormLevel: string;
  solarWind: number;
  bz: number;
}

export interface ConjTrendPoint {
  day: number;
  total: number;
  high: number;
  critical: number;
}

export interface RiskDistEntry {
  level: RiskLevel;
  count: number;
}

export interface OrbitBreakdownEntry {
  orbit: string;
  count: number;
}

export interface OGCounts {
  tracked: number;
  payloads: number;
  debris: number;
  rocketBodies: number;
  activeConj: number;
  criticalConj: number;
  highConj: number;
}

export interface OGFmt {
  km: (v: number) => string;
  int: (v: number) => string;
  time: (t: number) => string;
  rel: (t: number) => string;
}

export interface OGData {
  TOTAL: number;
  objects: SpaceObject[];
  conjunctions: Conjunction[];
  spaceWeather: SpaceWeather;
  conjTrend: ConjTrendPoint[];
  riskDist: RiskDistEntry[];
  orbitBreakdown: OrbitBreakdownEntry[];
  riskLevel: (score: number) => RiskLevel;
  factorsFor: (c: Conjunction) => Factor[];
  sensitivity: (c: Conjunction) => SensitivityPoint[];
  counts: OGCounts;
  fmt: OGFmt;
}

export const riskColor = (lvl: RiskLevel | string): string =>
  ({
    LOW: 'var(--risk-low)',
    MEDIUM: 'var(--risk-medium)',
    HIGH: 'var(--risk-high)',
    CRITICAL: 'var(--risk-critical)',
  }[lvl] ?? 'var(--risk-low)');

export const OG: OGData = (() => {
  // seeded RNG so reloads look stable
  let _s = 1337;
  const rnd = () => { _s = (_s * 1664525 + 1013904223) % 4294967296; return _s / 4294967296; };
  const pick = <T>(a: T[]): T => a[Math.floor(rnd() * a.length)];
  const range = (lo: number, hi: number) => lo + rnd() * (hi - lo);
  const int = (lo: number, hi: number) => Math.floor(range(lo, hi + 1));

  const ORBIT = ['LEO', 'MEO', 'GEO', 'HEO', 'SSO'] as const;
  const COUNTRIES = ['USA', 'CHN', 'RUS', 'ESA', 'IND', 'JPN', 'FRA', 'GBR', 'LUX', 'KOR'];
  const OPS = ['SpaceX', 'OneWeb', 'Planet', 'NOAA', 'Roscosmos', 'CNSA', 'ESA', 'Iridium', 'Telesat', 'ISRO', '—'];

  const NAME_STEMS = ['STARLINK', 'ONEWEB', 'COSMOS', 'IRIDIUM', 'FLOCK', 'SENTINEL', 'GLOBALSTAR', 'GONETS',
    'YAOGAN', 'NUSAT', 'LEMUR', 'SPIRE', 'CZ-6 DEB', 'FENGYUN DEB', 'SL-16 R/B', 'ARIANE DEB', 'METEOR', 'GPS BIIF'];

  function altFor(orbit: string) {
    switch (orbit) {
      case 'LEO': return range(340, 1200);
      case 'SSO': return range(600, 820);
      case 'MEO': return range(8000, 22000);
      case 'GEO': return 35786 + range(-40, 40);
      case 'HEO': return range(1200, 38000);
      default: return range(400, 1200);
    }
  }
  function velFor(orbit: string) {
    switch (orbit) {
      case 'LEO': case 'SSO': return range(7.4, 7.8);
      case 'MEO': return range(3.8, 4.9);
      case 'GEO': return range(3.05, 3.10);
      case 'HEO': return range(1.6, 7.2);
      default: return range(7, 7.8);
    }
  }

  const TOTAL = 30000;
  const N = 520;

  const objects: SpaceObject[] = [];
  for (let i = 0; i < N; i++) {
    const orbit = pick([...ORBIT]);
    const stem = pick(NAME_STEMS);
    const isDebris = stem.includes('DEB') || stem.includes('R/B') || rnd() < 0.18;
    const type: SpaceObject['type'] = stem.includes('R/B') ? 'Rocket Body' : (isDebris ? 'Debris' : pick(['Payload', 'Payload', 'Payload', 'Rocket Body'] as const));
    const norad = 20000 + int(0, 79000);
    const risk = Math.min(1, Math.max(0, (rnd() ** 2.4) * (orbit === 'LEO' ? 1.05 : 0.7)));
    objects.push({
      id: norad,
      norad,
      name: `${stem}-${int(100, 9999)}`,
      type,
      orbit: orbit as SpaceObject['orbit'],
      country: pick(COUNTRIES),
      operator: type === 'Debris' ? '—' : pick(OPS),
      lat: range(-82, 82),
      lon: range(-180, 180),
      alt: altFor(orbit),
      vel: velFor(orbit),
      incl: orbit === 'GEO' ? range(0, 3) : (orbit === 'SSO' ? range(97, 99) : range(0, 99)),
      risk,
      anomaly: rnd() < 0.06,
      launched: 2000 + int(-15, 25),
      epoch: Date.now() - int(0, 18) * 3600 * 1000,
    });
  }
  objects.sort((a, b) => b.risk - a.risk);

  function riskLevel(score: number): RiskLevel {
    if (score >= 0.75) return 'CRITICAL';
    if (score >= 0.5) return 'HIGH';
    if (score >= 0.25) return 'MEDIUM';
    return 'LOW';
  }

  const conjunctions: Conjunction[] = [];
  const M = 64;
  for (let i = 0; i < M; i++) {
    const a = pick(objects);
    let b = pick(objects);
    if (b.id === a.id) b = pick(objects);
    const score = Math.min(1, Math.max(0.02, rnd() ** 1.7));
    const miss = (1 - score) * range(2, 28) + range(0.05, 0.6);
    const tcaOffset = int(-6, 96) * 3600 * 1000 + int(0, 3600) * 1000;
    conjunctions.push({
      id: 'CDM-' + (48210 + i),
      primary: a,
      secondary: b,
      score,
      level: riskLevel(score),
      missKm: miss,
      relVel: range(0.2, 14.8),
      tca: Date.now() + tcaOffset,
      pc: score * range(0.6, 1.0) * 1e-3,
      orbit: a.orbit,
      screened: true,
    });
  }
  conjunctions.sort((a, b) => b.score - a.score);

  function factorsFor(c: Conjunction): Factor[] {
    const r = c.score;
    return [
      { name: 'Miss distance', detail: c.missKm.toFixed(2) + ' km', contrib: +( (1 - Math.min(1, c.missKm / 12)) * 0.42 ).toFixed(3) },
      { name: 'Relative velocity', detail: c.relVel.toFixed(2) + ' km/s', contrib: +( (c.relVel / 15) * 0.22 ).toFixed(3) },
      { name: 'Position covariance', detail: '±' + (range(0.3, 2.4)).toFixed(2) + ' km', contrib: +( (0.18 + r * 0.12) ).toFixed(3) },
      { name: 'Object size (RCS)', detail: range(0.4, 12).toFixed(1) + ' m²', contrib: +( (0.10 - r * 0.04) ).toFixed(3) },
      { name: 'TLE age', detail: int(2, 28) + ' h', contrib: +( (0.06 + r * 0.05) ).toFixed(3) },
      { name: 'Maneuver history', detail: c.primary.type === 'Payload' ? 'active' : 'none', contrib: +( (c.primary.type === 'Payload' ? -0.09 : 0.04) ).toFixed(3) },
    ].sort((x, y) => Math.abs(y.contrib) - Math.abs(x.contrib));
  }

  function sensitivity(c: Conjunction): SensitivityPoint[] {
    const center = c.score, bins = 22, out: SensitivityPoint[] = [];
    for (let i = 0; i < bins; i++) {
      const x = i / (bins - 1);
      const d = x - center;
      const v = Math.exp(-(d * d) / (2 * 0.018)) + 0.04 * rnd();
      out.push({ x, v });
    }
    const max = Math.max(...out.map(o => o.v));
    return out.map(o => ({ ...o, v: o.v / max }));
  }

  const kpSeries = Array.from({ length: 8 }, () => +(range(0.5, 6.2)).toFixed(1));
  kpSeries[6] = 5.3; kpSeries[7] = 4.7;
  const f107 = 168 + Math.round(range(-12, 14));
  const kpNow = kpSeries[kpSeries.length - 1];
  const stormLevel = kpNow >= 7 ? 'G3 Strong' : kpNow >= 5 ? 'G1 Minor' : 'Quiet';
  const spaceWeather: SpaceWeather = { f107, kp: kpNow, kpSeries, stormLevel, solarWind: Math.round(range(360, 620)), bz: +(range(-9, 4)).toFixed(1) };

  const conjTrend: ConjTrendPoint[] = Array.from({ length: 30 }, (_, i) => {
    const base = 40 + Math.sin(i / 3) * 10 + i * 0.4;
    return {
      day: i,
      total: Math.round(base + range(-6, 6)),
      high: Math.round(Math.max(0, base * 0.18 + range(-3, 4))),
      critical: Math.round(Math.max(0, base * 0.05 + range(-1, 2))),
    };
  });

  const dist: Record<RiskLevel, number> = { LOW: 0, MEDIUM: 0, HIGH: 0, CRITICAL: 0 };
  objects.forEach(o => dist[riskLevel(o.risk)]++);
  const scale = TOTAL / objects.length;
  const riskDist: RiskDistEntry[] = (Object.entries(dist) as [RiskLevel, number][]).map(([k, v]) => ({ level: k, count: Math.round(v * scale) }));

  const orbitDistMap: Record<string, number> = {};
  ORBIT.forEach(o => { orbitDistMap[o] = 0; });
  objects.forEach(o => { orbitDistMap[o.orbit] = (orbitDistMap[o.orbit] ?? 0) + 1; });
  const orbitBreakdown: OrbitBreakdownEntry[] = Object.entries(orbitDistMap).map(([k, v]) => ({ orbit: k, count: Math.round(v * scale) }));

  const fmt: OGFmt = {
    km: (v: number) => v >= 1000 ? (v / 1000).toFixed(1) + 'k' : v.toFixed(0),
    int: (v: number) => v.toLocaleString('en-US'),
    time: (t: number) => new Date(t).toISOString().replace('T', ' ').slice(0, 16) + 'Z',
    rel: (t: number) => {
      const d = t - Date.now(); const h = d / 3600000;
      if (Math.abs(h) < 1) return (d / 60000).toFixed(0) + 'm';
      if (Math.abs(h) < 48) return h.toFixed(1) + 'h';
      return (h / 24).toFixed(1) + 'd';
    },
  };

  return {
    TOTAL, objects, conjunctions, spaceWeather, conjTrend, riskDist, orbitBreakdown,
    riskLevel, factorsFor, sensitivity,
    counts: {
      tracked: TOTAL,
      payloads: Math.round(objects.filter(o => o.type === 'Payload').length * scale),
      debris: Math.round(objects.filter(o => o.type === 'Debris').length * scale),
      rocketBodies: Math.round(objects.filter(o => o.type === 'Rocket Body').length * scale),
      activeConj: conjunctions.length,
      criticalConj: conjunctions.filter(c => c.level === 'CRITICAL').length,
      highConj: conjunctions.filter(c => c.level === 'HIGH').length,
    },
    fmt,
  };
})();
