/* OrbitGuard — Conjunction detail (explainability + sensitivity) */
import { OG, riskColor } from '../lib/mockData';
import type { Conjunction, OGData } from '../lib/mockData';
import { Btn, Panel, RiskChip, TypeTag } from '../components/primitives';
import { Icon } from '../components/Icon';
import { Donut, Histogram, FactorBars } from '../components/charts';
import type { NavFn } from '../App';

interface ConjunctionDetailProps {
  data?: OGData;
  conj: Conjunction | null;
  nav: NavFn;
}

export function ConjunctionDetail({ data, conj, nav }: ConjunctionDetailProps) {
  const O = data ?? OG;
  const f = O.fmt;
  const c = conj ?? O.conjunctions[0] ?? OG.conjunctions[0];
  const factors = O.factorsFor(c);
  const sens = O.sensitivity(c);
  const p50 = c.score, p05 = Math.max(0, c.score - 0.11), p95 = Math.min(1, c.score + 0.09);
  const skewness = (0.3 + (((c.score * 997) % 1) * 0.2)).toFixed(2);

  const encounterRows: [string, string][] = [
    ['Time of closest approach', f.time(c.tca)],
    ['Miss distance', c.missKm.toFixed(3) + ' km'],
    ['Relative velocity', c.relVel.toFixed(3) + ' km/s'],
    ['Radial separation', (c.missKm * 0.42).toFixed(3) + ' km'],
    ['In-track separation', (c.missKm * 0.81).toFixed(3) + ' km'],
    ['Cross-track separation', (c.missKm * 0.36).toFixed(3) + ' km'],
  ];

  const credibleIntervals: [string, number][] = [['P05', p05], ['P50', p50], ['P95', p95]];

  return (
    <div className="page">
      <button className="btn btn-ghost btn-sm" style={{ marginBottom: 12, paddingLeft: 4 }} onClick={() => nav('conjunctions')}>
        <Icon name="chevL" size={14} /> Screening
      </button>
      <div className="page-head" style={{ alignItems: 'flex-start' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span className="mono" style={{ fontSize: 12, color: 'var(--tx-2)' }}>{c.id}</span>
            <RiskChip level={c.level} score={c.score} showScore />
          </div>
          <h1 style={{ marginTop: 5 }}>
            {c.primary.name}{' '}
            <span style={{ color: 'var(--tx-3)', fontWeight: 400 }}>×</span>{' '}
            {c.secondary.name}
          </h1>
          <div className="mono" style={{ fontSize: 12, color: 'var(--tx-2)', marginTop: 4 }}>
            TCA {f.time(c.tca)} · in {f.rel(c.tca)} · {c.orbit}
          </div>
        </div>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
          <Btn icon="crosshair" onClick={() => nav('globe', null, c)}>View on globe</Btn>
          <Btn variant="primary" icon="flag">Flag for review</Btn>
        </div>
      </div>

      <div className="grid" style={{ gridTemplateColumns: '1.1fr 1fr', alignItems: 'start' }}>
        <div className="grid">
          {/* parameters */}
          <Panel title="Encounter parameters" eyebrow="Conjunction data message">
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px 16px' }}>
              {encounterRows.map(([k, v]) => (
                <div key={k}>
                  <div className="eyebrow" style={{ marginBottom: 3 }}>{k}</div>
                  <div className="mono" style={{ fontSize: 15, color: 'var(--tx-0)' }}>{v}</div>
                </div>
              ))}
            </div>
            <div className="divider" style={{ margin: '14px 0' }} />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
              {[c.primary, c.secondary].map((o, i) => (
                <div key={i} style={{ background: 'var(--bg-inset)', borderRadius: 8, padding: 12, border: '1px solid var(--line-soft)' }}>
                  <div className="eyebrow" style={{ marginBottom: 5 }}>{i === 0 ? 'Primary' : 'Secondary'}</div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 6 }}>
                    <span style={{ fontWeight: 600, fontSize: 13 }}>{o.name}</span>
                    <TypeTag type={o.type} />
                  </div>
                  <div className="mono" style={{ fontSize: 11, color: 'var(--tx-2)', lineHeight: 1.7 }}>
                    NORAD {o.norad}<br />{o.orbit} · {o.alt.toFixed(0)} km · {o.country}
                  </div>
                </div>
              ))}
            </div>
          </Panel>

          {/* explainability */}
          <Panel title="Risk score drivers" eyebrow="Explainability · ranked contribution">
            <p style={{ fontSize: 12, color: 'var(--tx-2)', margin: '0 0 12px' }}>
              Factors ranked by contribution to the composite{' '}
              <b style={{ color: 'var(--tx-1)' }}>risk score</b> ({c.score.toFixed(3)}). Bars right of center raise risk; left of center lower it.
            </p>
            <FactorBars factors={factors} />
            <div className="legend" style={{ marginTop: 12 }}>
              <span className="legend-item"><span className="legend-swatch" style={{ background: 'var(--risk-high)' }} />Raises risk</span>
              <span className="legend-item"><span className="legend-swatch" style={{ background: 'var(--risk-low)' }} />Lowers risk</span>
            </div>
          </Panel>
        </div>

        <div className="grid">
          {/* score gauge */}
          <Panel title="Composite risk score" eyebrow="Model v4.2 · screening">
            <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
              <Donut
                size={120}
                thickness={14}
                segments={[
                  { value: c.score, color: riskColor(c.level) },
                  { value: 1 - c.score, color: 'var(--bg-inset)' },
                ]}
                center={{ top: c.score.toFixed(2), bottom: c.level }}
              />
              <div style={{ flex: 1 }}>
                <div className="eyebrow" style={{ marginBottom: 8 }}>90% credible interval</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                  {credibleIntervals.map(([k, v]) => (
                    <div key={k} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span className="mono" style={{ fontSize: 10.5, color: 'var(--tx-2)', width: 28 }}>{k}</span>
                      <div className="meter" style={{ flex: 1 }}>
                        <i style={{ width: (v * 100) + '%', background: k === 'P50' ? riskColor(c.level) : 'var(--accent-dim)' }} />
                      </div>
                      <span className="mono" style={{ fontSize: 11, width: 34, textAlign: 'right' }}>{v.toFixed(2)}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </Panel>

          {/* sensitivity */}
          <Panel title="Sensitivity analysis" eyebrow="Monte Carlo · 10,000 samples">
            <p style={{ fontSize: 12, color: 'var(--tx-2)', margin: '0 0 10px' }}>
              Distribution of the risk score under perturbed state and covariance inputs. Tight clustering indicates a well-constrained estimate.
            </p>
            <Histogram data={sens} center={c.score} height={140} />
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 10, marginTop: 12 }}>
              {([
                ['Std deviation', (0.04 + c.score * 0.02).toFixed(3)],
                ['Skewness', skewness],
                ['Stability', c.score > 0.6 ? 'High' : 'Moderate'],
              ] as [string, string][]).map(([k, v]) => (
                <div key={k} style={{ background: 'var(--bg-inset)', borderRadius: 6, padding: '8px 10px' }}>
                  <div className="eyebrow" style={{ marginBottom: 2 }}>{k}</div>
                  <div className="mono" style={{ fontSize: 13, color: 'var(--tx-0)' }}>{v}</div>
                </div>
              ))}
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}
