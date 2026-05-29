/* OrbitGuard — Settings */
import React, { useState } from 'react';
import { Panel, Toggle, Seg } from '../components/primitives';
import { Icon } from '../components/Icon';
import { ThemePicker } from '../components/ThemePicker';

interface SettingsProps {
  theme: string;
  setTheme: (v: string) => void;
}

interface DataSource {
  name: string;
  kind: string;
  status: string;
  latency: string;
  detail: string;
}

const sources: DataSource[] = [
  { name: 'Space-Track.org', kind: 'TLE catalog', status: 'online', latency: '1.2 s', detail: 'last sync 38 s ago' },
  { name: 'LeoLabs radar network', kind: 'Tracking data', status: 'online', latency: '0.8 s', detail: '14 sensors nominal' },
  { name: 'NOAA SWPC', kind: 'Space weather', status: 'online', latency: '2.4 s', detail: 'Kp / F10.7 nominal' },
  { name: 'Commercial SDA feed', kind: 'Optical tracking', status: 'degraded', latency: '11.5 s', detail: 'partial coverage — 2 sites offline' },
];

function Row({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '11px 0', borderBottom: '1px solid var(--line-soft)' }}>
      {children}
    </div>
  );
}

export function Settings({ theme, setTheme }: SettingsProps) {
  const [defaults, setDefaults] = useState({ trails: true, debris: true, autoRefresh: true, toasts: true });
  const [refreshInt, setRefreshInt] = useState('30');
  const tog = (k: keyof typeof defaults) => setDefaults(d => ({ ...d, [k]: !d[k] }));

  const displayToggles: [string, keyof typeof defaults][] = [
    ['Show orbit trails', 'trails'],
    ['Show debris by default', 'debris'],
    ['Auto-refresh data', 'autoRefresh'],
    ['Progress toasts', 'toasts'],
  ];

  return (
    <div className="page" style={{ maxWidth: 980 }}>
      <div className="page-head">
        <div>
          <div className="eyebrow" style={{ marginBottom: 4 }}>Configuration</div>
          <h1>Settings</h1>
        </div>
      </div>

      <div className="grid" style={{ gridTemplateColumns: '1fr 1fr', alignItems: 'start' }}>
        <Panel title="Data sources" eyebrow="Ingest status" style={{ gridColumn: '1 / -1' }}>
          <table className="tbl">
            <thead>
              <tr>
                <th>Source</th>
                <th>Feed</th>
                <th>Status</th>
                <th className="num">Latency</th>
                <th>Detail</th>
              </tr>
            </thead>
            <tbody>
              {sources.map(s => (
                <tr key={s.name} style={{ cursor: 'default' }}>
                  <td><span className="name">{s.name}</span></td>
                  <td className="dim">{s.kind}</td>
                  <td>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: s.status === 'online' ? 'var(--ok)' : 'var(--risk-medium)' }}>
                      <span style={{ width: 7, height: 7, borderRadius: 99, background: 'currentColor' }} />
                      {s.status}
                    </span>
                  </td>
                  <td className="num mono">{s.latency}</td>
                  <td className="mono faint" style={{ fontSize: 11 }}>{s.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>

        <Panel title="Risk model" eyebrow="Active configuration">
          <Row>
            <div>
              <div style={{ fontSize: 12.5, color: 'var(--tx-0)' }}>Model version</div>
              <div className="mono faint" style={{ fontSize: 11 }}>conjunction-screening</div>
            </div>
            <span className="tag">v4.2.1</span>
          </Row>
          <Row><span style={{ fontSize: 12.5 }}>Propagator</span><span className="mono dim" style={{ fontSize: 12 }}>SGP4 / SDP4</span></Row>
          <Row><span style={{ fontSize: 12.5 }}>Screening cadence</span><span className="mono dim" style={{ fontSize: 12 }}>every 15 min</span></Row>
          <Row><span style={{ fontSize: 12.5 }}>Monte Carlo samples</span><span className="mono dim" style={{ fontSize: 12 }}>10,000</span></Row>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: 11 }}>
            <span style={{ fontSize: 12.5 }}>Score threshold (alert)</span>
            <span className="mono" style={{ fontSize: 12, color: 'var(--accent-bright)' }}>≥ 0.50</span>
          </div>
        </Panel>

        <Panel title="Display defaults" eyebrow="Globe & panels">
          {displayToggles.map(([lbl, k]) => (
            <Row key={k}>
              <span style={{ fontSize: 12.5 }}>{lbl}</span>
              <Toggle on={defaults[k]} onClick={() => tog(k)} />
            </Row>
          ))}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: 11 }}>
            <span style={{ fontSize: 12.5 }}>Refresh interval</span>
            <Seg
              value={refreshInt}
              options={[{ v: '10', label: '10s' }, { v: '30', label: '30s' }, { v: '60', label: '60s' }]}
              onChange={setRefreshInt}
            />
          </div>
        </Panel>

        <Panel title="Appearance" eyebrow="Theme" style={{ gridColumn: '1 / -1' }}>
          <p style={{ fontSize: 12, color: 'var(--tx-2)', margin: '0 0 12px' }}>
            Four dark variants tuned for low-light operations, plus a light theme for briefings. Risk colors stay consistent across every theme.
          </p>
          <ThemePicker value={theme} onChange={setTheme} cols={5} />
          <div className="mono faint" style={{ fontSize: 10.5, marginTop: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
            <Icon name="info" size={12} /> Also switchable live from the Tweaks panel.
          </div>
        </Panel>
      </div>
    </div>
  );
}
