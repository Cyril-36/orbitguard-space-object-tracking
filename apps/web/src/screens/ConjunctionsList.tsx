/* OrbitGuard — Conjunctions list */
import { useState, useEffect } from 'react';
import { OG, riskColor } from '../lib/mockData';
import type { OGData } from '../lib/mockData';
import { Btn, Panel, EmptyState, Loading, Seg, RiskChip } from '../components/primitives';
import { Icon } from '../components/Icon';
import type { NavFn } from '../App';

interface ConjunctionsListProps {
  data?: OGData;
  nav: NavFn;
  onRunScreening: () => void;
}

export function ConjunctionsList({ data, nav, onRunScreening }: ConjunctionsListProps) {
  const O = data ?? OG;
  const f = O.fmt;
  const [loading, setLoading] = useState(true);
  const [level, setLevel] = useState('ALL');
  const [orbit, setOrbit] = useState('ALL');
  const [win, setWin] = useState('72');
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const t = setTimeout(() => setLoading(false), 650);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);

  const all = O.conjunctions.filter(c =>
    (level === 'ALL' || c.level === level) &&
    (orbit === 'ALL' || c.orbit === orbit) &&
    (c.tca - now) / 3600000 <= +win
  );

  const summary = (['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'] as const).map(l => ({
    l,
    n: O.conjunctions.filter(c => c.level === l).length,
  }));

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="eyebrow" style={{ marginBottom: 4 }}>Conjunction Screening</div>
          <h1>Close Approach Events</h1>
        </div>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 10, alignItems: 'center' }}>
          <span className="mono" style={{ fontSize: 11, color: 'var(--tx-2)', display: 'flex', alignItems: 'center', gap: 6 }}>
            <span className="pulse-dot" /> last screening 6 min ago
          </span>
          <Btn variant="primary" icon="radar" onClick={onRunScreening}>Run screening</Btn>
        </div>
      </div>

      {/* summary strip */}
      <div className="grid" style={{ gridTemplateColumns: 'repeat(4,1fr)', marginBottom: 14 }}>
        {summary.map(s => (
          <div key={s.l} className="stat" style={{ borderLeft: '3px solid ' + riskColor(s.l) }}>
            <span className="eyebrow">{s.l}</span>
            <div className="stat-val mono" style={{ color: riskColor(s.l) }}>{s.n}</div>
          </div>
        ))}
      </div>

      <Panel noBody>
        <div style={{ display: 'flex', gap: 10, padding: 12, borderBottom: '1px solid var(--line-soft)', alignItems: 'center', flexWrap: 'wrap' }}>
          <Icon name="filter" size={14} style={{ color: 'var(--tx-2)' }} />
          <div className="field" style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
            <span className="eyebrow">Risk</span>
            <select className="selectx" value={level} onChange={e => setLevel(e.target.value)}>
              {['ALL', 'CRITICAL', 'HIGH', 'MEDIUM', 'LOW'].map(o => <option key={o}>{o}</option>)}
            </select>
          </div>
          <div className="field" style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
            <span className="eyebrow">Orbit</span>
            <select className="selectx" value={orbit} onChange={e => setOrbit(e.target.value)}>
              {['ALL', 'LEO', 'MEO', 'GEO', 'HEO', 'SSO', 'UNKNOWN'].map(o => <option key={o}>{o}</option>)}
            </select>
          </div>
          <div className="field" style={{ flexDirection: 'row', alignItems: 'center', gap: 7, marginLeft: 'auto' }}>
            <span className="eyebrow">Window</span>
            <Seg
              value={win}
              options={[{ v: '24', label: '24H' }, { v: '72', label: '72H' }, { v: '168', label: '7D' }]}
              onChange={setWin}
            />
          </div>
        </div>

        {loading ? (
          <div style={{ padding: 16 }}><Loading rows={6} /></div>
        ) : all.length === 0 ? (
          <EmptyState
            icon="radar"
            title="No conjunctions in this window"
            body="No close approaches match the current filters. Widen the window or run a fresh screening pass against the latest catalog."
            action={<Btn variant="primary" sm icon="radar" onClick={onRunScreening}>Run screening</Btn>}
          />
        ) : (
          <table className="tbl">
            <thead>
              <tr>
                <th>Event</th>
                <th>Primary × Secondary</th>
                <th>Orbit</th>
                <th>TCA</th>
                <th className="num">Miss (km)</th>
                <th className="num">Rel. vel (km/s)</th>
                <th className="num">Risk score</th>
              </tr>
            </thead>
            <tbody>
              {all.map(c => (
                <tr key={c.id} onClick={() => nav('conjunction', c)}>
                  <td className="mono" style={{ color: 'var(--tx-2)' }}>{c.id}</td>
                  <td>
                    <div className="name" style={{ whiteSpace: 'nowrap' }}>
                      {c.primary.name} <span style={{ color: 'var(--tx-3)' }}>×</span> {c.secondary.name}
                    </div>
                    <div className="mono faint" style={{ fontSize: 10.5 }}>
                      {c.primary.norad} · {c.secondary.norad}
                    </div>
                  </td>
                  <td className="mono">{c.orbit}</td>
                  <td className="mono">
                    {f.time(c.tca)}<span style={{ color: 'var(--tx-3)' }}> · {f.rel(c.tca)}</span>
                  </td>
                  <td className="num mono" style={{ color: c.missKm < 1 ? 'var(--risk-high)' : 'var(--tx-1)' }}>
                    {c.missKm.toFixed(3)}
                  </td>
                  <td className="num mono">{c.relVel.toFixed(2)}</td>
                  <td className="num"><RiskChip level={c.level} score={c.score} showScore /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
    </div>
  );
}
