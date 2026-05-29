/* OrbitGuard — Toast notifications */
import { Icon } from './Icon';

export interface Toast {
  id: number;
  title: string;
  body?: string;
  icon?: string;
  color?: string;
  progress?: number;
  autoClose?: boolean;
  duration?: number;
}

interface ToastsProps {
  toasts: Toast[];
  dismiss: (id: number) => void;
}

export function Toasts({ toasts, dismiss }: ToastsProps) {
  return (
    <div className="toast-wrap">
      {toasts.map(t => (
        <div key={t.id} className="toast" style={{ borderLeftColor: t.color ?? 'var(--accent)' }}>
          <Icon name={t.icon ?? 'activity'} size={16} style={{ color: t.color ?? 'var(--accent)', marginTop: 1 }} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="t-title">{t.title}</div>
            {t.body && <div className="t-body">{t.body}</div>}
            {t.progress != null && (
              <div className="t-prog">
                <i style={{ width: t.progress + '%' }} />
              </div>
            )}
          </div>
          <button
            className="icon-btn"
            style={{ width: 22, height: 22, border: 'none', background: 'none' }}
            onClick={() => dismiss(t.id)}
          >
            <Icon name="x" size={13} />
          </button>
        </div>
      ))}
    </div>
  );
}
