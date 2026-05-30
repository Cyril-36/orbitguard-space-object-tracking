/* OrbitGuard — Satellite detail */
import { OG, riskColor } from '../lib/mockData';
import type { OGData, SpaceObject } from '../lib/mockData';
import { Btn, Panel, EmptyState, RiskChip, TypeTag } from '../components/primitives';
import { Icon } from '../components/Icon';
import { Donut, Spark } from '../components/charts';
import type { NavFn } from '../App';

interface SatelliteDetailProps {
  data?: OGData;
  obj: SpaceObject;
  nav: NavFn;
}

export function SatelliteDetail({ data, obj, nav }: SatelliteDetailProps) {
  const O = data ?? OG;
  const f = O.fmt;
  const lvl = O.riskLevel(obj.risk);
  const altHist = Array.from({ length: 24 }, (_, i) => obj.alt + Math.sin(i / 3) * 4 + (i * 0.1));
  const relatedConj = O.conjunctions.filter(c => c.primary.id === obj.id || c.secondary.id === obj.id).slice(0, 4);

  const stateVectorRows: [string, string][] = [
    ['Latitude', obj.lat.toFixed(3) + '°'],
    ['Longitude', obj.lon.toFixed(3) + '°'],
    ['Altitude', obj.alt.toFixed(1) + ' km'],
    ['Velocity', obj.vel.toFixed(3) + ' km/s'],
    ['Inclination', obj.incl.toFixed(2) + '°'],
    ['Period', (90 + obj.alt / 120).toFixed(1) + ' min'],
  ];

  return (
    <div className="page">
      <button className="btn btn-ghost btn-sm" style={{ marginBottom: 12, paddingLeft: 4 }} onClick={() => nav('satellites')}>
        <Icon name="chevL" size={14} /> Catalog
      </button>
      <div className="page-head" style={{ alignItems: 'flex-start' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <h1>{obj.name}</h1>
            <TypeTag type={obj.type} />
            {obj.anomaly && (
              <span className="chip risk-HIGH">
                <Icon name="alert" size={11} /> Anomaly
              </span>
            )}
          </div>
          <div className="mono" style={{ fontSize: 12, color: 'var(--tx-2)', marginTop: 4 }}>
            NORAD {obj.norad} · {obj.country} · {obj.operator} · {obj.orbit}
          </div>
        </div>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
          <Btn icon="crosshair" onClick={() => nav('globe', null, obj)}>View on globe</Btn>
        </div>
      </div>

      <div className="grid" style={{ gridTemplateColumns: '1fr 1fr 1fr', marginBottom: 14 }}>
        <Panel title="Current state vector" eyebrow="Propagated · 4 min ago">
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px 16px' }}>
            {stateVectorRows.map(([k, v]) => (
              <div key={k}>
                <div className="eyebrow" style={{ marginBottom: 3 }}>{k}</div>
                <div className="mono" style={{ fontSize: 14, color: 'var(--tx-0)' }}>{v}</div>
              </div>
            ))}
          </div>
        </Panel>

        <Panel title="Risk assessment" eyebrow="Model v4.2">
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 14 }}>
            <Donut
              size={86}
              thickness={11}
              segments={[
                { value: obj.risk, color: riskColor(lvl) },
                { value: 1 - obj.risk, color: 'var(--bg-inset)' },
              ]}
              center={{ top: obj.risk.toFixed(2), bottom: 'SCORE' }}
            />
            <div>
              <RiskChip level={lvl} />
              <div style={{ fontSize: 12, color: 'var(--tx-2)', marginTop: 8, maxWidth: 150 }}>
                Composite of conjunction exposure, orbital decay and maneuver capability.
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5 }}>
            <span className="dim">Anomaly status</span>
            <span style={{ color: obj.anomaly ? 'var(--risk-high)' : 'var(--ok)' }}>
              {obj.anomaly ? 'Flagged — telemetry drift' : 'Nominal'}
            </span>
          </div>
        </Panel>

        <Panel title="Altitude history" eyebrow="24h · decay watch">
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 4 }}>
            <span className="stat-val mono" style={{ fontSize: 22 }}>
              {obj.alt.toFixed(0)}<span className="unit">km</span>
            </span>
            <span className="mono" style={{ fontSize: 11, color: 'var(--risk-medium)' }}>−0.4 km/24h</span>
          </div>
          <Spark data={altHist} w={300} h={70} color="var(--accent)" />
          <div className="mono faint" style={{ fontSize: 10, marginTop: 6 }}>
            TLE epoch {f.time(obj.epoch)}
          </div>
        </Panel>
      </div>

      <Panel
        title="Conjunction exposure"
        eyebrow="Close approaches · 72h window"
        actions={
          <Btn sm variant="ghost" iconR="chevR" onClick={() => nav('conjunctions')}>Screening</Btn>
        }
      >
        {relatedConj.length === 0 ? (
          <EmptyState
            icon="check"
            title="No conjunctions in window"
            body="This object has no flagged close approaches in the next 72 hours."
          />
        ) : (
          <table className="tbl">
            <thead>
              <tr>
                <th>Secondary object</th>
                <th>TCA</th>
                <th className="num">Miss (km)</th>
                <th className="num">Rel. vel</th>
                <th className="num">Risk</th>
              </tr>
            </thead>
            <tbody>
              {relatedConj.map(c => {
                const other = c.primary.id === obj.id ? c.secondary : c.primary;
                return (
                  <tr key={c.id} onClick={() => nav('conjunction', c)}>
                    <td>
                      <span className="name">{other.name}</span>{' '}
                      <span className="mono faint" style={{ fontSize: 11 }}>{other.norad}</span>
                    </td>
                    <td className="mono">{f.time(c.tca)}</td>
                    <td className="num mono">{c.missKm.toFixed(2)}</td>
                    <td className="num mono">{c.relVel.toFixed(2)}</td>
                    <td className="num"><RiskChip level={c.level} score={c.score} showScore /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Panel>
    </div>
  );
}
