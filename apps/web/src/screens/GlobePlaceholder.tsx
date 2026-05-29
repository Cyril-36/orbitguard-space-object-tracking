/* OrbitGuard — Globe placeholder (full canvas globe is a separate task) */

export function GlobePlaceholder() {
  return (
    <div
      className="globe-stars"
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        height: '100%',
        width: '100%',
      }}
    >
      <div
        className="glass"
        style={{
          padding: '32px 48px',
          textAlign: 'center',
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
          alignItems: 'center',
        }}
      >
        <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="var(--accent)" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3.6 9h16.8M3.6 15h16.8M12 3a14 14 0 0 0 0 18M12 3a14 14 0 0 1 0 18" />
        </svg>
        <div style={{ fontFamily: 'var(--font-display)', fontSize: 18, fontWeight: 600, color: 'var(--tx-0)' }}>
          3D Globe — mounts here
        </div>
        <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--tx-2)', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
          Full canvas globe in follow-up task
        </div>
      </div>
    </div>
  );
}
