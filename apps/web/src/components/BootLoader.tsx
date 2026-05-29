/* OrbitGuard — Boot loader.
   A monochrome spinning globe with real coastlines (Natural Earth via world-atlas,
   bundled offline) plus orbiting "whirl" arcs. Dark-themed to match the console.
   Faithful port of the design prototype's Globe Loader. */
import { useEffect, useRef } from 'react';
import { geoOrthographic, geoPath, geoGraticule } from 'd3-geo';
import { mesh } from 'topojson-client';
import worldRaw from 'world-atlas/countries-110m.json';

// Build coastline + border meshes once, synchronously (no network).
const topology = worldRaw as unknown as Parameters<typeof mesh>[0];
const countries = (worldRaw as { objects: { countries: unknown } }).objects
  .countries as Parameters<typeof mesh>[1];
const COAST = mesh(topology, countries, (a, b) => a === b);
const BORDERS = mesh(topology, countries, (a, b) => a !== b);

// Fixed dark-theme config (no Tweaks panel for the boot state).
const CFG = {
  size: 208,
  spin: 22, // deg/sec
  tilt: 14,
  weight: 1.1,
  whirlSpeed: 90, // deg/sec
  whirlArcs: 2,
  graticule: true,
  borders: false,
  ink: '210, 232, 245', // light strokes on dark (rgb triplet)
  disc: 'rgba(18, 26, 40, 0.55)', // subtle dark disc
};

const ink = (a: number) => `rgba(${CFG.ink}, ${a})`;

function GlobeLoaderCanvas() {
  const cvs = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = cvs.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const size = CFG.size;
    const R = size * 0.4;
    const cx = size / 2;
    const cy = size / 2;

    canvas.width = size * dpr;
    canvas.height = size * dpr;
    canvas.style.width = size + 'px';
    canvas.style.height = size + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const projection = geoOrthographic().clipAngle(90).precision(0.4).scale(R).translate([cx, cy]);
    const path = geoPath(projection, ctx);
    const sphere = { type: 'Sphere' } as const;
    const graticule = geoGraticule().step([15, 15])();

    let raf = 0;
    let lambda = -125;
    let whirl = 0;
    let last = performance.now();

    function draw() {
      if (!ctx) return;
      projection.rotate([lambda, CFG.tilt]);
      ctx.clearRect(0, 0, size, size);

      // whirl arcs (behind globe)
      for (let i = 0; i < CFG.whirlArcs; i++) {
        const rr = R + 8 + i * 6;
        const start = ((whirl * (i % 2 ? -0.7 : 1) + i * 180) * Math.PI) / 180;
        const span = ((62 - i * 8) * Math.PI) / 180;
        ctx.beginPath();
        ctx.arc(cx, cy, rr, start, start + span);
        ctx.strokeStyle = ink(0.4 - i * 0.08);
        ctx.lineWidth = CFG.weight * 1.1;
        ctx.lineCap = 'round';
        ctx.stroke();
        const ex = cx + Math.cos(start + span) * rr;
        const ey = cy + Math.sin(start + span) * rr;
        ctx.beginPath();
        ctx.arc(ex, ey, CFG.weight * 1.1, 0, Math.PI * 2);
        ctx.fillStyle = ink(0.5 - i * 0.1);
        ctx.fill();
      }

      // globe disc (masks the whirl behind the globe)
      ctx.beginPath();
      path(sphere);
      ctx.fillStyle = CFG.disc;
      ctx.fill();

      // graticule
      if (CFG.graticule) {
        ctx.beginPath();
        path(graticule);
        ctx.strokeStyle = ink(0.22);
        ctx.lineWidth = CFG.weight * 0.6;
        ctx.stroke();
      }

      // interior borders (optional)
      if (CFG.borders) {
        ctx.beginPath();
        path(BORDERS);
        ctx.strokeStyle = ink(0.45);
        ctx.lineWidth = CFG.weight * 0.7;
        ctx.stroke();
      }

      // coastlines
      ctx.beginPath();
      path(COAST);
      ctx.strokeStyle = ink(0.82);
      ctx.lineWidth = CFG.weight * 0.95;
      ctx.lineJoin = 'round';
      ctx.stroke();

      // limb outline
      ctx.beginPath();
      path(sphere);
      ctx.strokeStyle = ink(1);
      ctx.lineWidth = CFG.weight * 1.5;
      ctx.stroke();
    }

    function frame(now: number) {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      lambda -= dt * CFG.spin;
      whirl -= dt * CFG.whirlSpeed;
      draw();
      raf = requestAnimationFrame(frame);
    }
    draw(); // immediate first paint
    frame(performance.now());

    return () => cancelAnimationFrame(raf);
  }, []);

  return <canvas ref={cvs} style={{ display: 'block' }} />;
}

export function BootLoader() {
  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1000,
        background: 'var(--bg-0)',
        display: 'grid',
        placeItems: 'center',
        animation: 'bootFade 0.3s ease',
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 18 }}>
        <GlobeLoaderCanvas />
        <div
          className="eyebrow"
          style={{ color: 'var(--tx-2)', letterSpacing: '0.22em' }}
        >
          Initialising orbital telemetry
        </div>
      </div>
    </div>
  );
}
