/* OrbitGuard — shared primitives */
import React from 'react';
import { Icon } from './Icon';
import type { RiskLevel } from '../lib/mockData';

/* ---- RiskChip ---- */
interface RiskChipProps {
  level: RiskLevel;
  score?: number;
  showScore?: boolean;
}

export function RiskChip({ level, score, showScore }: RiskChipProps) {
  return (
    <span className={'chip risk-' + level}>
      <svg className="glyph" viewBox="0 0 8 8">
        {level === 'CRITICAL' && <path d="M4 0L8 8H0z" fill="currentColor" />}
        {level === 'HIGH' && <rect x="0.5" y="0.5" width="7" height="7" fill="currentColor" />}
        {level === 'MEDIUM' && <path d="M4 0l4 4-4 4-4-4z" fill="currentColor" />}
        {level === 'LOW' && <circle cx="4" cy="4" r="3.4" fill="currentColor" />}
      </svg>
      {level}
      {showScore && score != null ? (
        <span style={{ opacity: 0.75, marginLeft: 2 }}>· {score.toFixed(2)}</span>
      ) : null}
    </span>
  );
}

/* ---- TypeTag ---- */
interface TypeTagProps {
  type: string;
}

export function TypeTag({ type }: TypeTagProps) {
  const cls = type === 'Payload' ? 'payload' : type === 'Debris' ? 'debris' : '';
  const short =
    type === 'Rocket Body' ? 'R/B' : type === 'Payload' ? 'PAY' : type === 'Debris' ? 'DEB' : 'UNK';
  return (
    <span className={'tag ' + cls} title={type}>
      {short}
    </span>
  );
}

/* ---- Panel ---- */
interface PanelProps {
  title?: string;
  eyebrow?: string;
  actions?: React.ReactNode;
  children?: React.ReactNode;
  style?: React.CSSProperties;
  bodyStyle?: React.CSSProperties;
  noBody?: boolean;
}

export function Panel({ title, eyebrow, actions, children, style, bodyStyle, noBody }: PanelProps) {
  return (
    <section className="panel" style={style}>
      {(title || actions) && (
        <div className="panel-head">
          <div>
            {eyebrow && <div className="eyebrow" style={{ marginBottom: 2 }}>{eyebrow}</div>}
            {title && <h3>{title}</h3>}
          </div>
          {actions && <div className="panel-actions">{actions}</div>}
        </div>
      )}
      {noBody ? children : <div className="panel-body" style={bodyStyle}>{children}</div>}
    </section>
  );
}

/* ---- Stat ---- */
interface StatProps {
  icon?: string;
  label: string;
  value: React.ReactNode;
  unit?: string;
  delta?: string;
  deltaDir?: 'up' | 'down';
  accent?: boolean;
}

export function Stat({ icon, label, value, unit, delta, deltaDir, accent }: StatProps) {
  return (
    <div className="stat">
      <div className="stat-top">
        {icon && (
          <Icon
            name={icon}
            size={14}
            className="stat-ico"
            style={accent ? { color: 'var(--accent)' } : undefined}
          />
        )}
        <span className="eyebrow">{label}</span>
      </div>
      <div className="stat-val">
        {value}
        {unit && <span className="unit">{unit}</span>}
      </div>
      {delta != null && (
        <div className={'stat-delta ' + (deltaDir === 'up' ? 'up' : deltaDir === 'down' ? 'down' : 'dim')}>
          {deltaDir && <Icon name={deltaDir === 'up' ? 'arrowU' : 'arrowD'} size={11} />}
          {delta}
        </div>
      )}
    </div>
  );
}

/* ---- Btn ---- */
interface BtnProps {
  children?: React.ReactNode;
  variant?: string;
  sm?: boolean;
  icon?: string;
  iconR?: string;
  onClick?: () => void;
  disabled?: boolean;
  style?: React.CSSProperties;
  title?: string;
}

export function Btn({ children, variant, sm, icon, iconR, onClick, disabled, style, title }: BtnProps) {
  return (
    <button
      className={'btn' + (variant ? ' btn-' + variant : '') + (sm ? ' btn-sm' : '')}
      onClick={onClick}
      disabled={disabled}
      style={style}
      title={title}
    >
      {icon && <Icon name={icon} size={sm ? 13 : 15} />}
      {children}
      {iconR && <Icon name={iconR} size={sm ? 13 : 15} />}
    </button>
  );
}

/* ---- EmptyState ---- */
interface EmptyStateProps {
  icon?: string;
  title: string;
  body?: string;
  action?: React.ReactNode;
}

export function EmptyState({ icon, title, body, action }: EmptyStateProps) {
  return (
    <div className="state">
      <div className="state-ico">
        <Icon name={icon ?? 'radar'} size={22} />
      </div>
      <h4>{title}</h4>
      {body && <p>{body}</p>}
      {action}
    </div>
  );
}

/* ---- ErrorState ---- */
interface ErrorStateProps {
  title?: string;
  body?: string;
  onRetry?: () => void;
}

export function ErrorState({ title, body, onRetry }: ErrorStateProps) {
  return (
    <div className="state">
      <div
        className="state-ico"
        style={{ color: 'var(--risk-high)', borderColor: 'color-mix(in oklch, var(--risk-high) 35%, var(--line))' }}
      >
        <Icon name="alert" size={22} />
      </div>
      <h4>{title ?? 'Data source unavailable'}</h4>
      {body && <p>{body}</p>}
      {onRetry && (
        <Btn sm icon="refresh" onClick={onRetry}>
          Retry
        </Btn>
      )}
    </div>
  );
}

/* ---- Loading ---- */
interface LoadingProps {
  rows?: number;
}

export function Loading({ rows = 3 }: LoadingProps) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 9, padding: 4 }}>
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <div className="skel" style={{ width: 28, height: 28, borderRadius: 6 }} />
          <div className="skel" style={{ height: 11, flex: 1, maxWidth: 120 + (i * 37) % 160 }} />
          <div className="skel" style={{ height: 11, width: 50, marginLeft: 'auto' }} />
        </div>
      ))}
    </div>
  );
}

/* ---- Toggle ---- */
interface ToggleProps {
  on: boolean;
  onClick: () => void;
}

export function Toggle({ on, onClick }: ToggleProps) {
  return (
    <button className={'toggle' + (on ? ' on' : '')} onClick={onClick} aria-pressed={on}>
      <i />
    </button>
  );
}

/* ---- Seg ---- */
interface SegOption {
  v: string;
  label: string;
}

interface SegProps {
  value: string;
  options: SegOption[];
  onChange: (v: string) => void;
}

export function Seg({ value, options, onChange }: SegProps) {
  return (
    <div className="seg">
      {options.map(o => (
        <button key={o.v} className={value === o.v ? 'on' : ''} onClick={() => onChange(o.v)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/* ---- CountryTag ---- */
interface CountryTagProps {
  c: string;
}

export function CountryTag({ c }: CountryTagProps) {
  return (
    <span className="mono" style={{ fontSize: 11, color: 'var(--tx-2)' }}>
      {c}
    </span>
  );
}
