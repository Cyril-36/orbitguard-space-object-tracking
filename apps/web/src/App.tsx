/* OrbitGuard — App shell, router, global search, toasts */
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { OG, riskColor } from './lib/mockData';
import type { SpaceObject, Conjunction } from './lib/mockData';
import { Icon } from './components/Icon';
import { RiskChip } from './components/primitives';
import { Toasts } from './components/Toasts';
import type { Toast } from './components/Toasts';
import { TweaksPanel, TweakSection, useTweaks } from './components/TweaksPanel';
import { ThemePicker } from './components/ThemePicker';
import { Dashboard } from './screens/Dashboard';
import { SatelliteCatalog } from './screens/SatelliteCatalog';
import { SatelliteDetail } from './screens/SatelliteDetail';
import { ConjunctionsList } from './screens/ConjunctionsList';
import { ConjunctionDetail } from './screens/ConjunctionDetail';
import { Settings } from './screens/Settings';
import { GlobeScreen } from './screens/GlobeScreen';
import { BootLoader } from './components/BootLoader';

// ---------- Types ----------

type Screen = 'dashboard' | 'globe' | 'satellites' | 'satellite' | 'conjunctions' | 'conjunction' | 'settings';
type NavParam = SpaceObject | Conjunction | null | undefined;

export type NavFn = (screen: Screen, param?: NavParam, extra?: NavParam) => void;

// ---------- Tweak defaults ----------

const TWEAK_DEFAULTS = { theme: 'dark' };

// ---------- Brand mark ----------

function BrandMark() {
  return (
    <svg viewBox="0 0 26 26" width="26" height="26" fill="none">
      <circle cx="13" cy="13" r="5.2" fill="none" stroke="var(--accent)" strokeWidth="1.6" />
      <circle cx="13" cy="13" r="2" fill="var(--accent)" />
      <ellipse cx="13" cy="13" rx="11.5" ry="5" stroke="var(--tx-2)" strokeWidth="1.2" transform="rotate(-28 13 13)" />
      <circle cx="22.4" cy="8.2" r="1.7" fill="var(--accent-bright)" />
    </svg>
  );
}

// ---------- Nav items ----------

interface NavItem {
  id: Screen;
  label: string;
  icon: string;
  badge?: string;
}

const NAV: NavItem[] = [
  { id: 'dashboard',    label: 'Overview',    icon: 'gauge' },
  { id: 'globe',        label: '3D Globe',    icon: 'globe' },
  { id: 'satellites',   label: 'Satellites',  icon: 'satellite' },
  { id: 'conjunctions', label: 'Conjunctions', icon: 'target', badge: 'crit' },
];

// ---------- Global Search ----------

interface GlobalSearchProps {
  onPick: NavFn;
}

function GlobalSearch({ onPick }: GlobalSearchProps) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const h = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);

  const results = q
    ? OG.objects.filter(o =>
        o.name.toLowerCase().includes(q.toLowerCase()) || String(o.norad).includes(q)
      ).slice(0, 7)
    : [];

  return (
    <div className="search" ref={ref} style={{ position: 'relative' }}>
      <Icon name="search" size={15} />
      <input
        placeholder="Search objects, NORAD ID, conjunctions…"
        value={q}
        onChange={e => { setQ(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
      />
      <kbd>/</kbd>
      {open && q && (
        <div
          className="glass"
          style={{ position: 'absolute', top: 'calc(100% + 6px)', left: 0, right: 0, padding: 6, zIndex: 50, maxHeight: 340, overflowY: 'auto' }}
        >
          {results.length === 0 ? (
            <div style={{ padding: 12, color: 'var(--tx-2)', fontSize: 12 }}>No objects found for "{q}".</div>
          ) : (
            results.map(o => (
              <button
                key={o.id}
                onClick={() => { onPick('satellite', o); setOpen(false); setQ(''); }}
                style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', padding: '7px 9px', background: 'none', border: 'none', borderRadius: 5, cursor: 'pointer', textAlign: 'left' }}
                onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.background = 'var(--bg-2)'; }}
                onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.background = 'none'; }}
              >
                <Icon name="satellite" size={14} style={{ color: 'var(--tx-2)' }} />
                <span style={{ flex: 1, color: 'var(--tx-0)', fontSize: 12.5 }}>{o.name}</span>
                <span className="mono faint" style={{ fontSize: 11 }}>{o.norad}</span>
                <RiskChip level={OG.riskLevel(o.risk)} />
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}

// ---------- App ----------

export default function App() {
  const f = OG.fmt;
  const [screen, setScreen] = useState<Screen>('dashboard');
  const [param, setParam] = useState<NavParam>(null);
  const [focusConj, setFocusConj] = useState<Conjunction | null>(null);
  const [booting, setBooting] = useState(true);
  const [tw, setTweak] = useTweaks(TWEAK_DEFAULTS);
  const theme = tw.theme as string;
  const setTheme = (v: string) => setTweak('theme', v);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [alerts, setAlerts] = useState(OG.counts.criticalConj);
  const tid = useRef(1);

  useEffect(() => {
    document.body.dataset.theme = theme;
  }, [theme]);

  // brief boot loader on first mount ("waking up orbital telemetry gateway")
  useEffect(() => {
    const t = setTimeout(() => setBooting(false), 1400);
    return () => clearTimeout(t);
  }, []);

  const dismiss = useCallback((id: number) => setToasts(ts => ts.filter(t => t.id !== id)), []);

  const pushToast = useCallback((t: Omit<Toast, 'id'>) => {
    const id = tid.current++;
    setToasts(ts => [...ts, { id, ...t }]);
    if (t.autoClose !== false) setTimeout(() => dismiss(id), t.duration ?? 5200);
    return id;
  }, [dismiss]);

  const nav: NavFn = useCallback((s, p, extra) => {
    setScreen(s);
    if (s === 'globe') setFocusConj((extra ?? p ?? null) as Conjunction | null);
    else setParam(p ?? null);
    document.querySelector('.main')?.scrollTo(0, 0);
  }, []);

  const runScreening = useCallback(() => {
    const id = tid.current++;
    setToasts(ts => [...ts, { id, title: 'Screening job queued', body: 'Propagating 30,142 objects · SGP4', icon: 'radar', progress: 4, autoClose: false }]);
    let p = 4;
    const iv = setInterval(() => {
      p += 8 + Math.random() * 14;
      if (p >= 100) {
        clearInterval(iv);
        setToasts(ts => ts.map(t => t.id === id ? { ...t, progress: 100 } : t));
        setTimeout(() => {
          dismiss(id);
          pushToast({ title: 'Screening complete', body: '64 conjunctions · 9 critical · 71 high', icon: 'check', color: 'var(--ok)' });
        }, 500);
      } else {
        setToasts(ts => ts.map(t => t.id === id
          ? { ...t, progress: Math.min(99, p), body: `Propagating ${Math.round(p / 100 * 30142).toLocaleString()} / 30,142 objects` }
          : t
        ));
      }
    }, 420);
  }, [dismiss, pushToast]);

  // simulate periodic real-time alert
  useEffect(() => {
    const iv = setInterval(() => {
      const c = OG.conjunctions[Math.floor(Math.random() * 8)];
      pushToast({
        title: 'New high-risk conjunction',
        body: `${c.primary.name} × ${c.secondary.name} · score ${c.score.toFixed(2)}`,
        icon: 'alert',
        color: riskColor(c.level),
      });
      setAlerts(a => a + 1);
    }, 26000);
    return () => clearInterval(iv);
  }, [pushToast]);

  const sw = OG.spaceWeather;
  const isGlobe = screen === 'globe';

  const activeNav = ({
    dashboard: 'dashboard', globe: 'globe',
    satellites: 'satellites', satellite: 'satellites',
    conjunctions: 'conjunctions', conjunction: 'conjunctions',
    settings: 'settings',
  } as Record<Screen, string>)[screen];

  let view: React.ReactNode;
  if (screen === 'dashboard')       view = <Dashboard nav={nav} onRunScreening={runScreening} />;
  else if (screen === 'globe')      view = <GlobeScreen nav={nav} focusConj={focusConj} />;
  else if (screen === 'satellites') view = <SatelliteCatalog nav={nav} />;
  else if (screen === 'satellite')  view = <SatelliteDetail obj={(param as SpaceObject) ?? OG.objects[0]} nav={nav} />;
  else if (screen === 'conjunctions') view = <ConjunctionsList nav={nav} onRunScreening={runScreening} />;
  else if (screen === 'conjunction')  view = <ConjunctionDetail conj={(param as Conjunction) ?? null} nav={nav} />;
  else if (screen === 'settings')   view = <Settings theme={theme} setTheme={setTheme} />;

  return (
    <div className="app">
      {booting && <BootLoader />}
      {/* Brand */}
      <div className="brand">
        <div className="brand-mark"><BrandMark /></div>
        <div>
          <div className="brand-name">Orbit<b>Guard</b></div>
          <div className="brand-sub">SSA · OPS CONSOLE</div>
        </div>
      </div>

      {/* Header */}
      <header className="head">
        <GlobalSearch onPick={nav} />
        <div className="head-spacer" />
        <div className="head-chip" title="Space weather — geomagnetic activity">
          <Icon name="sun" size={14} style={{ color: sw.kp >= 5 ? 'var(--risk-medium)' : 'var(--accent)' }} />
          <span className="lbl">Kp</span>
          <span style={{ color: sw.kp >= 5 ? 'var(--risk-medium)' : 'var(--tx-0)' }}>{sw.kp.toFixed(1)}</span>
          <span style={{ color: 'var(--line-strong)' }}>·</span>
          <span className="lbl">F10.7</span>
          <span>{f.int(sw.f107)}</span>
        </div>
        <button className="icon-btn" title="Alerts" onClick={() => nav('conjunctions')}>
          <Icon name="bell" size={16} />
          {alerts > 0 && <span className="dot">{alerts > 9 ? '9+' : alerts}</span>}
        </button>
        <button className="icon-btn" title="Settings" onClick={() => nav('settings')}>
          <Icon name="settings" size={16} />
        </button>
      </header>

      {/* Nav */}
      <nav className="nav">
        {NAV.map(n => (
          <button
            key={n.id}
            className={'nav-item' + (activeNav === n.id ? ' active' : '')}
            onClick={() => nav(n.id)}
          >
            <Icon name={n.icon} size={16} />
            <span>{n.label}</span>
            {n.badge === 'crit' && (
              <span className="badge-count" style={{ color: 'var(--risk-critical)' }}>
                {OG.counts.criticalConj}
              </span>
            )}
          </button>
        ))}
        <div className="divider" style={{ margin: '10px 6px' }} />
        <button className={'nav-item' + (activeNav === 'settings' ? ' active' : '')} onClick={() => nav('settings')}>
          <Icon name="settings" size={16} /><span>Settings</span>
        </button>

        <div style={{ marginTop: 'auto', padding: '12px 8px 4px' }}>
          <div className="eyebrow" style={{ marginBottom: 8 }}>System status</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 11.5, color: 'var(--tx-1)' }}>
              <span className="pulse-dot" /> Catalog synced
            </div>
            <div className="mono faint" style={{ fontSize: 10 }}>4 feeds · 1 degraded</div>
          </div>
        </div>
      </nav>

      {/* Main */}
      <main className={'main' + (isGlobe ? ' flush' : '')}>{view}</main>

      <Toasts toasts={toasts} dismiss={dismiss} />

      <TweaksPanel title="Tweaks">
        <TweakSection label="Console theme" />
        <div style={{ marginTop: 2 }}>
          <ThemePicker value={theme} onChange={setTheme} cols={1} />
        </div>
      </TweaksPanel>
    </div>
  );
}
