/* OrbitGuard — ThemePicker + THEMES catalog */

export interface Theme {
  id: string;
  name: string;
  mode: string;
  base: string;
  panel: string;
  accent: string;
}

export const THEMES: Theme[] = [
  { id: 'dark',   name: 'Mission Dark', mode: 'Dark · default', base: '#0d111a', panel: '#171c27', accent: '#5cc8e6' },
  { id: 'aurora', name: 'Aurora',       mode: 'Dark · teal',    base: '#0b1513', panel: '#152120', accent: '#3fd6a9' },
  { id: 'nebula', name: 'Nebula',       mode: 'Dark · violet',  base: '#11101e', panel: '#1b1a2b', accent: '#a98bf2' },
  { id: 'carbon', name: 'Carbon',       mode: 'Dark · graphite',base: '#15171b', panel: '#1f2228', accent: '#9cc3df' },
  { id: 'light',  name: 'Daylight',     mode: 'Light',          base: '#f3f1ec', panel: '#ffffff', accent: '#3b6fd0' },
];

interface ThemePickerProps {
  value: string;
  onChange: (id: string) => void;
  cols?: number;
}

export function ThemePicker({ value, onChange, cols = 2 }: ThemePickerProps) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: `repeat(${cols},1fr)`, gap: 8 }}>
      {THEMES.map(th => {
        const on = value === th.id;
        return (
          <button
            key={th.id}
            onClick={() => onChange(th.id)}
            title={th.name}
            style={{
              textAlign: 'left', padding: 0, borderRadius: 9, overflow: 'hidden', cursor: 'pointer',
              border: '1px solid ' + (on ? th.accent : 'var(--line)'),
              boxShadow: on ? `0 0 0 1px ${th.accent}, 0 0 18px -6px ${th.accent}` : 'none',
              background: 'var(--bg-1)',
            }}
          >
            <div style={{ height: 40, background: th.base, position: 'relative', display: 'flex', alignItems: 'center', padding: '0 8px', gap: 6 }}>
              <span style={{ width: 16, height: 16, borderRadius: 5, background: th.panel, border: '1px solid rgba(255,255,255,0.08)' }} />
              <span style={{ flex: 1, height: 5, borderRadius: 3, background: th.accent, opacity: 0.85 }} />
              <span style={{ width: 5, height: 5, borderRadius: 99, background: th.accent }} />
              {on && (
                <span style={{ position: 'absolute', top: 6, right: 6, width: 14, height: 14, borderRadius: 99, background: th.accent, display: 'grid', placeItems: 'center' }}>
                  <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke={th.base} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M20 6 9 17l-5-5" />
                  </svg>
                </span>
              )}
            </div>
            <div style={{ padding: '7px 9px' }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--tx-0)' }}>{th.name}</div>
              <div className="mono" style={{ fontSize: 9.5, color: 'var(--tx-2)', letterSpacing: '0.04em', textTransform: 'uppercase' }}>{th.mode}</div>
            </div>
          </button>
        );
      })}
    </div>
  );
}
