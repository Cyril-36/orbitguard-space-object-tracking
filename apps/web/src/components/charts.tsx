/* OrbitGuard — lightweight SVG charts (no libs) */
import type { SensitivityPoint, Factor } from '../lib/mockData';

/* ---- Area + line trend ---- */
interface AreaKey {
  k: string;
  color: string;
}

interface AreaTrendProps {
  data: Record<string, number>[];
  keys: AreaKey[];
  height?: number;
}

export function AreaTrend({ data, keys, height = 150 }: AreaTrendProps) {
  const w = 560, h = height, pad = { l: 4, r: 4, t: 10, b: 4 };
  const rawMax = Math.max(0, ...data.map(d => d[keys[0].k] ?? 0));
  const max = rawMax > 0 ? rawMax * 1.1 : 1;
  const x = (i: number) =>
    pad.l + (data.length <= 1 ? 0 : (i / (data.length - 1)) * (w - pad.l - pad.r));
  const y = (v: number) => pad.t + (1 - v / max) * (h - pad.t - pad.b);
  const line = (k: string) =>
    data.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(d[k] ?? 0).toFixed(1)}`).join(' ');
  const area = (k: string) =>
    line(k) + ` L${x(data.length - 1)} ${h - pad.b} L${x(0)} ${h - pad.b} Z`;

  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" height={h} preserveAspectRatio="none" style={{ display: 'block' }}>
      <defs>
        {keys.map((kk, i) => (
          <linearGradient key={i} id={'og-g' + kk.k} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={kk.color} stopOpacity="0.28" />
            <stop offset="100%" stopColor={kk.color} stopOpacity="0" />
          </linearGradient>
        ))}
      </defs>
      {[0.25, 0.5, 0.75].map((g, i) => (
        <line
          key={i}
          x1={pad.l} x2={w - pad.r}
          y1={pad.t + g * (h - pad.t - pad.b)}
          y2={pad.t + g * (h - pad.t - pad.b)}
          stroke="var(--line-soft)" strokeWidth="1" strokeDasharray="2 4"
        />
      ))}
      {keys.map((kk, i) => (
        <path key={'a' + i} d={area(kk.k)} fill={`url(#og-g${kk.k})`} />
      ))}
      {keys.map((kk, i) => (
        <path key={'l' + i} d={line(kk.k)} fill="none" stroke={kk.color} strokeWidth="2" />
      ))}
    </svg>
  );
}

/* ---- Donut (risk distribution) ---- */
interface DonutSegment {
  value: number;
  color: string;
}

interface DonutCenter {
  top: string;
  bottom: string;
}

interface DonutProps {
  segments: DonutSegment[];
  size?: number;
  thickness?: number;
  center?: DonutCenter;
}

export function Donut({ segments, size = 132, thickness = 16, center }: DonutProps) {
  const r = (size - thickness) / 2, c = size / 2, circ = 2 * Math.PI * r;
  const total = segments.reduce((s, x) => s + x.value, 0) || 1;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      <circle cx={c} cy={c} r={r} fill="none" stroke="var(--bg-inset)" strokeWidth={thickness} />
      {segments.map((s, i) => {
        const frac = s.value / total, off = circ * (1 - frac);
        const prior = segments.slice(0, i).reduce((sum, segment) => sum + segment.value, 0);
        const rot = (prior / total) * 360 - 90;
        return (
          <circle
            key={i} cx={c} cy={c} r={r} fill="none"
            stroke={s.color} strokeWidth={thickness}
            strokeDasharray={`${circ - off} ${off}`} strokeDashoffset="0"
            transform={`rotate(${rot} ${c} ${c})`} strokeLinecap="butt"
          />
        );
      })}
      {center && (
        <>
          <text x={c} y={c - 2} textAnchor="middle" fontFamily="var(--font-mono)" fontSize="22" fontWeight="500" fill="var(--tx-0)">{center.top}</text>
          <text x={c} y={c + 15} textAnchor="middle" fontFamily="var(--font-mono)" fontSize="9" letterSpacing="1.5" fill="var(--tx-2)">{center.bottom}</text>
        </>
      )}
    </svg>
  );
}

/* ---- Horizontal bars (orbit breakdown) ---- */
interface HBarItem {
  label: string;
  value: number;
  color?: string;
  display: string;
}

interface HBarsProps {
  data: HBarItem[];
  color?: string;
}

export function HBars({ data, color = 'var(--accent)' }: HBarsProps) {
  const max = Math.max(...data.map(d => d.value));
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
      {data.map((d, i) => (
        <div key={i} style={{ display: 'grid', gridTemplateColumns: '48px 1fr 64px', alignItems: 'center', gap: 10 }}>
          <span className="mono" style={{ fontSize: 11, color: 'var(--tx-1)' }}>{d.label}</span>
          <div className="meter">
            <i style={{ width: (d.value / max * 100) + '%', background: d.color ?? color }} />
          </div>
          <span className="mono tnum" style={{ fontSize: 11.5, color: 'var(--tx-1)', textAlign: 'right' }}>{d.display}</span>
        </div>
      ))}
    </div>
  );
}

/* ---- Vertical bars (Kp index) ---- */
interface KpBarsProps {
  data: number[];
  height?: number;
}

export function KpBars({ data, height = 88 }: KpBarsProps) {
  const max = 9;
  const col = (v: number) =>
    v >= 7 ? 'var(--risk-critical)' : v >= 5 ? 'var(--risk-high)' : v >= 4 ? 'var(--risk-medium)' : 'var(--risk-low)';
  return (
    <div style={{ display: 'flex', alignItems: 'flex-end', gap: 5, height }}>
      {data.map((v, i) => (
        <div key={i} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, height: '100%', justifyContent: 'flex-end' }}>
          <div style={{ width: '100%', height: (v / max * 100) + '%', background: col(v), borderRadius: '2px 2px 0 0', minHeight: 3, opacity: i === data.length - 1 ? 1 : 0.62 }} />
          <span className="mono" style={{ fontSize: 8.5, color: 'var(--tx-3)' }}>
            {(data.length - 1 - i) === 0 ? 'now' : `-${(data.length - 1 - i) * 3}h`}
          </span>
        </div>
      ))}
    </div>
  );
}

/* ---- Sensitivity histogram ---- */
interface HistogramProps {
  data: SensitivityPoint[];
  center: number;
  height?: number;
}

export function Histogram({ data, center, height = 130 }: HistogramProps) {
  const w = 520, h = height, pad = 6;
  const bw = (w - pad * 2) / data.length;
  const cx = pad + center * (w - pad * 2);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" height={h} preserveAspectRatio="none" style={{ display: 'block' }}>
      {data.map((d, i) => {
        const bh = d.v * (h - 22);
        const within = Math.abs(d.x - center) < 0.06;
        return (
          <rect key={i} x={pad + i * bw + 1} y={h - 16 - bh} width={bw - 2} height={bh}
            rx="1.5" fill={within ? 'var(--accent)' : 'var(--accent-dim)'} opacity={within ? 0.95 : 0.4} />
        );
      })}
      <line x1={cx} x2={cx} y1="2" y2={h - 16} stroke="var(--accent-bright)" strokeWidth="1.5" strokeDasharray="3 3" />
      <text x={cx} y={h - 4} textAnchor="middle" fontFamily="var(--font-mono)" fontSize="9" fill="var(--accent-bright)">
        score {center.toFixed(2)}
      </text>
    </svg>
  );
}

/* ---- Factor contribution bars (diverging) ---- */
interface FactorBarsProps {
  factors: Factor[];
}

export function FactorBars({ factors }: FactorBarsProps) {
  const max = Math.max(...factors.map(f => Math.abs(f.contrib)));
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
      {factors.map((f, i) => {
        const pos = f.contrib >= 0;
        const wpct = (Math.abs(f.contrib) / max) * 50;
        return (
          <div key={i} style={{ display: 'grid', gridTemplateColumns: '152px 1fr 60px', alignItems: 'center', gap: 12, padding: '8px 0', borderBottom: i < factors.length - 1 ? '1px solid var(--line-soft)' : 'none' }}>
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <span style={{ fontSize: 12, color: 'var(--tx-0)', fontWeight: 500 }}>{f.name}</span>
              <span className="mono" style={{ fontSize: 10, color: 'var(--tx-2)' }}>{f.detail}</span>
            </div>
            <div style={{ position: 'relative', height: 18, display: 'flex', alignItems: 'center' }}>
              <div style={{ position: 'absolute', left: '50%', top: 0, bottom: 0, width: 1, background: 'var(--line)' }} />
              <div style={{
                position: 'absolute',
                left: pos ? '50%' : `calc(50% - ${wpct}%)`,
                width: wpct + '%',
                height: 10,
                borderRadius: 2,
                background: pos ? 'var(--risk-high)' : 'var(--risk-low)',
                opacity: 0.85,
              }} />
            </div>
            <span className="mono tnum" style={{ fontSize: 11.5, textAlign: 'right', color: pos ? 'var(--risk-high)' : 'var(--risk-low)' }}>
              {pos ? '+' : '−'}{Math.abs(f.contrib).toFixed(3)}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/* ---- Sparkline ---- */
interface SparkProps {
  data: number[];
  color?: string;
  w?: number;
  h?: number;
}

export function Spark({ data, color = 'var(--accent)', w = 80, h = 24 }: SparkProps) {
  const max = Math.max(...data), min = Math.min(...data);
  const rng = max - min || 1;
  const pts = data
    .map((d, i) => `${(i / (data.length - 1) * w).toFixed(1)},${(h - ((d - min) / rng) * h).toFixed(1)}`)
    .join(' ');
  return (
    <svg width={w} height={h} style={{ display: 'block' }}>
      <polyline points={pts} fill="none" stroke={color} strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  );
}
