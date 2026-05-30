/* OrbitGuard — Globe screen (full-bleed hero + overlay panels) */
import { useEffect, useState } from 'react';
import { OG, riskColor } from '../lib/mockData';
import type { SpaceObject, Conjunction, OGData } from '../lib/mockData';
import { Icon } from '../components/Icon';
import { Toggle, Seg, Btn } from '../components/primitives';
import { Globe } from '../components/Globe';
import type { NavFn } from '../App';

interface GlobeScreenProps {
  data?: OGData;
  nav: NavFn;
  focusConj?: Conjunction | SpaceObject | null;
}

export function GlobeScreen({ data, nav, focusConj }: GlobeScreenProps) {
  const O = data ?? OG, f = O.fmt;
  const [classes, setClasses] = useState<Record<string, boolean>>({ LEO: true, MEO: true, GEO: true, HEO: true, SSO: true, UNKNOWN: true });
  const [debris, setDebris] = useState(true);
  const [trails, setTrails] = useState(true);
  const [orbits, setOrbits] = useState(false);
  const [maxObj, setMaxObj] = useState(160);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [selected, setSelected] = useState<SpaceObject | null>(null);
  const [tpos, setTpos] = useState(62);
  const [count, setCount] = useState(0);
  const [clockNow, setClockNow] = useState(() => Date.now());

  const highlightIds = focusConj && 'primary' in focusConj
    ? [focusConj.primary.id, focusConj.secondary.id]
    : focusConj
      ? [focusConj.id]
    : O.conjunctions.slice(0, 4).flatMap(c => [c.primary.id]);
  const toggleClass = (k: string) => setClasses(c => ({ ...c, [k]: !c[k] }));

  useEffect(() => {
    const t = setInterval(() => setClockNow(Date.now()), 15_000);
    return () => clearInterval(t);
  }, []);

  const clockBase = clockNow + (tpos - 50) * 36 * 60000;

  const SPEED_OPTIONS: { v: string; label: string }[] = [
    { v: '1', label: '1×' },
    { v: '30', label: '30×' },
    { v: '120', label: '120×' },
    { v: '600', label: '600×' },
  ];

  const TOGGLES: [string, boolean, () => void][] = [
    ['Debris objects', debris, () => setDebris(d => !d)],
    ['Orbit trails', trails, () => setTrails(t => !t)],
    ['Orbit paths', orbits, () => setOrbits(o => !o)],
  ];

  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <Globe
        data={O}
        playing={playing}
        speed={speed}
        showDebris={debris}
        showTrails={trails}
        showOrbits={orbits}
        maxObjects={maxObj}
        orbitClasses={classes}
        selected={selected?.id}
        highlightIds={highlightIds}
        onSelect={setSelected}
        onCount={setCount}
      />

      {/* top-left: filters */}
      <div className="glass" style={{ position: 'absolute', top: 16, left: 16, width: 232, padding: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
          <Icon name="sliders" size={14} style={{ color: 'var(--accent)' }} />
          <span className="eyebrow">Display filters</span>
        </div>
        <div className="eyebrow" style={{ marginBottom: 7 }}>Orbit class</div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 14 }}>
          {Object.keys(classes).map(k => (
            <button
              key={k}
              onClick={() => toggleClass(k)}
              className="mono"
              style={{
                fontSize: 11,
                padding: '3px 9px',
                borderRadius: 4,
                border: '1px solid ' + (classes[k] ? 'var(--accent-line)' : 'var(--line)'),
                background: classes[k] ? 'var(--accent-ghost)' : 'var(--bg-inset)',
                color: classes[k] ? 'var(--accent-bright)' : 'var(--tx-2)',
                cursor: 'pointer',
              }}
            >
              {k}
            </button>
          ))}
        </div>
        {TOGGLES.map(([lbl, val, fn]) => (
          <div key={lbl} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '5px 0' }}>
            <span style={{ fontSize: 12, color: 'var(--tx-1)', whiteSpace: 'nowrap' }}>{lbl}</span>
            <Toggle on={val} onClick={fn} />
          </div>
        ))}
        <div className="divider" style={{ margin: '10px 0' }} />
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
          <span className="eyebrow">Max visible</span>
          <span className="mono" style={{ fontSize: 11, color: 'var(--accent-bright)' }}>{maxObj}</span>
        </div>
        <input
          type="range" min="40" max="300" step="20" value={maxObj}
          onChange={e => setMaxObj(+e.target.value)}
          style={{ width: '100%', accentColor: 'var(--accent)' }}
        />
        <div className="mono" style={{ fontSize: 10, color: 'var(--tx-3)', marginTop: 8, display: 'flex', justifyContent: 'space-between' }}>
          <span>rendering {count}</span><span>of {f.int(O.counts.tracked)}</span>
        </div>
      </div>

      {/* top-right: legend + conjunction watch (hidden when object selected) */}
      {!selected && (
        <div style={{ position: 'absolute', top: 16, right: 16, display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'flex-end' }}>
          <div className="glass" style={{ padding: '10px 13px' }}>
            <div className="legend" style={{ flexDirection: 'column', gap: 6 }}>
              <span className="legend-item">
                <span className="legend-swatch" style={{ background: 'rgb(120,210,240)', borderRadius: 99 }} />
                Active payload
              </span>
              <span className="legend-item">
                <span className="legend-swatch" style={{ background: 'rgb(140,155,175)', borderRadius: 99 }} />
                Debris / R/B
              </span>
              <span className="legend-item">
                <span className="legend-swatch" style={{ background: 'rgb(232,116,59)', borderRadius: 99 }} />
                Conjunction watch
              </span>
            </div>
          </div>
        </div>
      )}

      {/* selected object detail */}
      {selected && (
        <div className="glass" style={{ position: 'absolute', top: 16, right: 16, width: 286, padding: 0, animation: 'toastIn .25s' }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, padding: '13px 14px 10px', borderBottom: '1px solid var(--line-soft)' }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="eyebrow" style={{ marginBottom: 3 }}>Selected object</div>
              <div style={{ fontFamily: 'var(--font-display)', fontSize: 15, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {selected.name}
              </div>
              <div className="mono" style={{ fontSize: 11, color: 'var(--tx-2)' }}>NORAD {selected.norad}</div>
            </div>
            <button className="icon-btn" style={{ width: 26, height: 26 }} onClick={() => setSelected(null)}>
              <Icon name="x" size={14} />
            </button>
          </div>
          <div style={{ padding: 14, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '11px 14px' }}>
            {(
              [
                ['Type', selected.type],
                ['Orbit', selected.orbit],
                ['Altitude', selected.alt.toFixed(0) + ' km'],
                ['Velocity', selected.vel.toFixed(2) + ' km/s'],
                ['Inclination', selected.incl.toFixed(1) + '°'],
                ['Operator', selected.operator],
              ] as [string, string][]
            ).map(([k, v]) => (
              <div key={k}>
                <div className="eyebrow" style={{ marginBottom: 2 }}>{k}</div>
                <div className="mono" style={{ fontSize: 12.5, color: 'var(--tx-0)' }}>{v}</div>
              </div>
            ))}
            <div style={{ gridColumn: '1 / -1' }}>
              <div className="eyebrow" style={{ marginBottom: 4 }}>Risk score</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <div className="meter" style={{ flex: 1 }}>
                  <i style={{ width: (selected.risk * 100) + '%', background: riskColor(O.riskLevel(selected.risk)) }} />
                </div>
                <span className="mono" style={{ fontSize: 12, color: riskColor(O.riskLevel(selected.risk)) }}>
                  {selected.risk.toFixed(2)}
                </span>
              </div>
            </div>
          </div>
          <div style={{ padding: '0 14px 14px', display: 'flex', gap: 8 }}>
            <Btn sm variant="ghost" icon="eye" style={{ flex: 1 }} onClick={() => nav('satellite', selected)}>Details</Btn>
            <Btn sm variant="primary" icon="crosshair" style={{ flex: 1 }}>Track</Btn>
          </div>
        </div>
      )}

      {/* bottom: time controls */}
      <div
        className="glass"
        style={{
          position: 'absolute',
          bottom: 18,
          left: '50%',
          transform: 'translateX(-50%)',
          width: 'min(720px, calc(100% - 320px))',
          padding: '12px 16px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <button
            className="icon-btn"
            style={{ width: 38, height: 38, background: 'var(--accent)', color: 'oklch(0.2 0.02 250)', borderColor: 'transparent' }}
            onClick={() => setPlaying(p => !p)}
          >
            <Icon name={playing ? 'pause' : 'play'} size={17} fill />
          </button>
          <div style={{ flex: 1 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 5 }}>
              <span className="mono" style={{ fontSize: 11, color: 'var(--accent-bright)' }}>{f.time(clockBase)}</span>
              <span className="mono" style={{ fontSize: 10.5, color: 'var(--tx-2)' }}>
                T{tpos >= 50 ? '+' : '−'}{Math.abs((tpos - 50) * 0.6).toFixed(1)}h · propagated
              </span>
            </div>
            <input
              type="range" min="0" max="100" value={tpos}
              onChange={e => setTpos(+e.target.value)}
              style={{ width: '100%', accentColor: 'var(--accent)' }}
            />
          </div>
          <Seg
            value={String(speed)}
            options={SPEED_OPTIONS}
            onChange={v => setSpeed(Number(v))}
          />
        </div>
      </div>
    </div>
  );
}
