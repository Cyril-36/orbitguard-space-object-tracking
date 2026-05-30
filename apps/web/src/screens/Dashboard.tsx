/* OrbitGuard — Dashboard / Mission Overview */
import { OG, riskColor } from '../lib/mockData';
import type { OGData } from '../lib/mockData';
import { Btn, Panel, Seg, Stat } from '../components/primitives';
import { AreaTrend, Donut, HBars, KpBars } from '../components/charts';
import { RiskChip } from '../components/primitives';
import type { NavFn } from '../App';

interface DashboardProps {
  data?: OGData;
  nav: NavFn;
  onRunScreening: () => void;
}

export function Dashboard({ data, nav, onRunScreening }: DashboardProps) {
  const O = data ?? OG;
  const f = O.fmt;
  const top = O.conjunctions.slice(0, 6);
  const riskSegs = O.riskDist.map(d => ({ value: d.count, color: riskColor(d.level), level: d.level }));
  const sw = O.spaceWeather;
  const trendTotal = O.conjTrend.reduce((sum, point) => sum + point.total, 0);
  const trendHigh = O.conjTrend.reduce((sum, point) => sum + point.high, 0);
  const trendCritical = O.conjTrend.reduce((sum, point) => sum + point.critical, 0);
  const screenedRiskObjects = O.riskDist.reduce((sum, entry) => sum + entry.count, 0);
  const catalogCenter =
    screenedRiskObjects >= 1000 ? f.int(screenedRiskObjects).split(',')[0] + 'k' : f.int(screenedRiskObjects);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="eyebrow" style={{ marginBottom: 4 }}>Mission Overview</div>
          <h1>Orbital Situational Awareness</h1>
        </div>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 10, alignItems: 'center' }}>
          <span className="mono" style={{ fontSize: 11, color: 'var(--tx-2)', display: 'flex', alignItems: 'center', gap: 6 }}>
            <span className="pulse-dot" /> Live · synced {new Date().toUTCString().slice(17, 22)}Z
          </span>
          <Btn variant="primary" icon="radar" onClick={onRunScreening}>Run screening</Btn>
        </div>
      </div>

      {/* Stat row */}
      <div className="grid" style={{ gridTemplateColumns: 'repeat(5,1fr)', marginBottom: 14 }}>
        <Stat icon="database" label="Tracked objects" value={f.int(O.counts.tracked)} delta="+182 / 24h" deltaDir="up" />
        <Stat icon="target" label="Active conjunctions" value={O.counts.activeConj} accent delta="screening live" />
        <Stat icon="alert" label="Critical / High" value={`${O.counts.criticalConj} / ${O.counts.highConj}`} delta="+3 / 24h" deltaDir="up" />
        <Stat icon="satellite" label="Active payloads" value={f.int(O.counts.payloads)} />
        <Stat icon="zap" label="Debris objects" value={f.int(O.counts.debris)} delta="+96 / 24h" deltaDir="up" />
      </div>

      <div className="grid" style={{ gridTemplateColumns: '1.6fr 1fr', alignItems: 'start' }}>
        {/* left column */}
        <div className="grid">
          <Panel title="Conjunction events" eyebrow="30-day trend"
            actions={
              <Seg
                value="30d"
                options={[{ v: '7d', label: '7D' }, { v: '30d', label: '30D' }, { v: '90d', label: '90D' }]}
                onChange={() => {}}
              />
            }>
            <div style={{ display: 'flex', gap: 24, marginBottom: 10 }}>
              <div><div className="stat-val mono" style={{ fontSize: 22 }}>{f.int(trendTotal)}</div><div className="eyebrow">total · 30d</div></div>
              <div><div className="stat-val mono" style={{ fontSize: 22, color: 'var(--risk-high)' }}>{f.int(trendHigh)}</div><div className="eyebrow">high</div></div>
              <div><div className="stat-val mono" style={{ fontSize: 22, color: 'var(--risk-critical)' }}>{f.int(trendCritical)}</div><div className="eyebrow">critical</div></div>
            </div>
            <AreaTrend
              data={O.conjTrend as unknown as Record<string, number>[]}
              height={150}
              keys={[
                { k: 'total', color: 'var(--accent)' },
                { k: 'high', color: 'var(--risk-high)' },
              ]}
            />
            <div className="legend" style={{ marginTop: 10 }}>
              <span className="legend-item"><span className="legend-swatch" style={{ background: 'var(--accent)' }} />Total events</span>
              <span className="legend-item"><span className="legend-swatch" style={{ background: 'var(--risk-high)' }} />High+ risk</span>
            </div>
          </Panel>

          <div className="grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
            <Panel title="Risk distribution" eyebrow="Catalog · screened">
              <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
                <Donut
                  segments={riskSegs}
                  center={{ top: catalogCenter, bottom: 'OBJECTS' }}
                />
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, flex: 1 }}>
                  {O.riskDist.slice().reverse().map(d => (
                    <div key={d.level} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span className="legend-swatch" style={{ background: riskColor(d.level), borderRadius: 2 }} />
                      <span style={{ fontSize: 11.5, color: 'var(--tx-1)', flex: 1 }}>{d.level}</span>
                      <span className="mono tnum" style={{ fontSize: 11.5, color: 'var(--tx-0)' }}>{f.int(d.count)}</span>
                    </div>
                  ))}
                </div>
              </div>
            </Panel>

            <Panel title="Orbit regimes" eyebrow="By population">
              <HBars data={O.orbitBreakdown.map(d => ({ label: d.orbit, value: d.count, display: f.int(d.count) }))} />
            </Panel>
          </div>
        </div>

        {/* right column */}
        <div className="grid">
          <Panel
            title="High-risk alerts"
            eyebrow="Requires review"
            actions={<Btn sm variant="ghost" iconR="chevR" onClick={() => nav('conjunctions')}>All</Btn>}
          >
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              {top.map((c, i) => (
                <button
                  key={c.id}
                  onClick={() => nav('conjunction', c)}
                  style={{
                    display: 'grid', gridTemplateColumns: '1fr auto', gap: 8, alignItems: 'center',
                    padding: '10px 4px',
                    borderBottom: i < top.length - 1 ? '1px solid var(--line-soft)' : 'none',
                    background: 'none', border: 'none', borderRadius: 4, textAlign: 'left', cursor: 'pointer', width: '100%',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 12.5, color: 'var(--tx-0)', fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {c.primary.name} <span style={{ color: 'var(--tx-3)' }}>×</span> {c.secondary.name}
                    </div>
                    <div className="mono" style={{ fontSize: 10.5, color: 'var(--tx-2)', marginTop: 2 }}>
                      TCA {f.rel(c.tca)} · miss {c.missKm.toFixed(2)} km · {c.relVel.toFixed(1)} km/s
                    </div>
                  </div>
                  <RiskChip level={c.level} score={c.score} showScore />
                </button>
              ))}
            </div>
          </Panel>

          <Panel
            title="Space weather"
            eyebrow="NOAA SWPC feed"
            actions={
              <span className={'chip ' + (sw.kp >= 5 ? 'risk-HIGH' : 'risk-LOW')}>{sw.stormLevel}</span>
            }
          >
            <div className="row" style={{ marginBottom: 14 }}>
              <div style={{ flex: 1 }}>
                <div className="eyebrow">F10.7 flux</div>
                <div className="stat-val mono" style={{ fontSize: 24 }}>{sw.f107}<span className="unit">sfu</span></div>
              </div>
              <div style={{ flex: 1 }}>
                <div className="eyebrow">Kp index</div>
                <div className="stat-val mono" style={{ fontSize: 24, color: sw.kp >= 5 ? 'var(--risk-high)' : 'var(--tx-0)' }}>{sw.kp.toFixed(1)}</div>
              </div>
              <div style={{ flex: 1 }}>
                <div className="eyebrow">Solar wind</div>
                <div className="stat-val mono" style={{ fontSize: 24 }}>{sw.solarWind}<span className="unit">km/s</span></div>
              </div>
            </div>
            <div className="eyebrow" style={{ marginBottom: 6 }}>Kp · last 24h (3h bins)</div>
            <KpBars data={sw.kpSeries} />
          </Panel>
        </div>
      </div>
    </div>
  );
}
