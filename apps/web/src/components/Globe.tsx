/* OrbitGuard — Canvas 3D globe (hero).
   Real-ish: rotating dot-Earth + graticule + day/night terminator,
   orbiting satellites with trails, conjunction highlights, click-select. */

import { useRef, useEffect } from 'react';
import { OG } from '../lib/mockData';
import type { OGData, SpaceObject } from '../lib/mockData';

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;

interface OrbitalEntry {
  ref: SpaceObject;
  inc: number;
  raan: number;
  phase: number;
  r: number;
  speed: number;
  type: SpaceObject['type'];
  orbit: SpaceObject['orbit'];
  risk: number;
}

interface HitEntry {
  id: number;
  sx: number;
  sy: number;
  o: OrbitalEntry;
}

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

// ---- build the orbital display pool from the catalog ----
function buildPool(data: OGData): OrbitalEntry[] {
  const seen = new Set<number>();
  const pool: SpaceObject[] = [];
  const add = (o: SpaceObject | null | undefined) => {
    if (o && !seen.has(o.id)) { seen.add(o.id); pool.push(o); }
  };
  // ensure conjunction participants are present + highlightable
  data.conjunctions.slice(0, 20).forEach(c => { add(c.primary); add(c.secondary); });
  data.objects.forEach(add);
  return pool.slice(0, 300).map(o => {
    const altDisp = 1.08 + 0.86 * (1 - Math.exp(-o.alt / 9000));
    return {
      ref: o,
      inc: (o.incl || 45) * DEG,
      raan: ((o.norad * 47) % 360) * DEG,
      phase: ((o.norad * 113) % 360) * DEG,
      r: altDisp,
      speed: 1 / Math.pow(altDisp, 1.5), // Keplerian-ish: lower = faster
      type: o.type,
      orbit: o.orbit,
      risk: o.risk,
    };
  });
}

// fibonacci sphere for surface dots
interface DotPoint extends Vec3 {
  land: boolean;
}

function sphereDots(n: number): DotPoint[] {
  const pts: DotPoint[] = [];
  const gold = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - (i / (n - 1)) * 2;
    const r = Math.sqrt(1 - y * y), th = gold * i;
    // pseudo-landmass: cluster brightness via noise-ish function of lat/lon
    const lon = Math.atan2(Math.sin(th) * r, Math.cos(th) * r);
    const lat = Math.asin(y);
    const land = (Math.sin(lat * 3.1 + 1) * Math.cos(lon * 2.3) + Math.sin(lon * 1.7 - lat * 2));
    pts.push({ x: Math.cos(th) * r, y, z: Math.sin(th) * r, land: land > 0.35 });
  }
  return pts;
}

export interface GlobeProps {
  data?: OGData;
  playing: boolean;
  speed: number;
  showDebris: boolean;
  showTrails: boolean;
  showOrbits: boolean;
  maxObjects: number;
  orbitClasses: Record<string, boolean>;
  selected?: number | null;
  highlightIds: number[];
  onSelect: (obj: SpaceObject | null) => void;
  onCount?: (n: number) => void;
}

export function Globe(props: GlobeProps) {
  const data = props.data ?? OG;
  const cvs = useRef<HTMLCanvasElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const stateRef = useRef<GlobeProps>(props);
  const poolRef = useRef<OrbitalEntry[] | null>(null);
  const dotsRef = useRef<DotPoint[] | null>(null);
  const yawRef = useRef(0);
  const tRef = useRef(0);
  const rafRef = useRef(0);
  const hitRef = useRef<HitEntry[]>([]);

  // latest props in a ref so the raf loop reads fresh values
  useEffect(() => { stateRef.current = props; });
  useEffect(() => { poolRef.current = buildPool(data); }, [data]);

  if (!poolRef.current) poolRef.current = buildPool(data);
  if (!dotsRef.current) dotsRef.current = sphereDots(1500);

  useEffect(() => {
    const canvas = cvs.current!;
    const wrapEl = wrap.current!;
    const ctx = canvas.getContext('2d')!;
    let W = 0, H = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    function resize() {
      const rect = wrapEl.getBoundingClientRect();
      W = rect.width; H = rect.height;
      canvas.width = W * dpr; canvas.height = H * dpr;
      canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    resize();
    const ro = new ResizeObserver(resize); ro.observe(wrapEl);

    const tilt = -20 * DEG;
    let last = performance.now();

    function rot(p: Vec3, yaw: number): Vec3 {
      // yaw about Y, then tilt about X
      const x = p.x * Math.cos(yaw) + p.z * Math.sin(yaw);
      const z = -p.x * Math.sin(yaw) + p.z * Math.cos(yaw);
      const y = p.y;
      const y2 = y * Math.cos(tilt) - z * Math.sin(tilt);
      const z2 = y * Math.sin(tilt) + z * Math.cos(tilt);
      return { x, y: y2, z: z2 };
    }

    let lastCount = -1;
    function frame(now: number) {
      try {
        const st = stateRef.current;
        const dt = Math.min(0.05, (now - last) / 1000); last = now;
        yawRef.current += dt * 0.05 * (st.playing ? 1 : 0.0);
        // actually always gently spin for "alive" feel:
        yawRef.current += dt * 0.015;
        tRef.current += dt * (st.playing ? (st.speed || 1) : 0);

        const cx = W / 2, cy = H / 2;
        const R = Math.min(W, H) * 0.30;
        const yaw = yawRef.current;

        ctx.clearRect(0, 0, W, H);

        // ---- atmosphere glow ----
        const atm = ctx.createRadialGradient(cx, cy, R * 0.9, cx, cy, R * 1.5);
        atm.addColorStop(0, 'rgba(90,180,230,0.16)');
        atm.addColorStop(0.5, 'rgba(70,150,210,0.05)');
        atm.addColorStop(1, 'rgba(70,150,210,0)');
        ctx.fillStyle = atm;
        ctx.beginPath(); ctx.arc(cx, cy, R * 1.5, 0, TAU); ctx.fill();

        // ---- earth disc base ----
        const disc = ctx.createRadialGradient(cx - R * 0.35, cy - R * 0.4, R * 0.1, cx, cy, R);
        disc.addColorStop(0, 'rgba(28,52,74,1)');
        disc.addColorStop(0.7, 'rgba(16,30,46,1)');
        disc.addColorStop(1, 'rgba(9,18,30,1)');
        ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.fillStyle = disc; ctx.fill();

        // sun direction (for day/night shading) — fixed in screen space, upper-left
        const sun: Vec3 = { x: -0.55, y: 0.45, z: 0.7 };

        // ---- surface dots ----
        const dots = dotsRef.current!;
        for (let i = 0; i < dots.length; i++) {
          const p = rot(dots[i], yaw);
          if (p.z <= 0.02) continue;
          const sx = cx + p.x * R, sy = cy - p.y * R;
          const lit = Math.max(0, p.x * sun.x + p.y * sun.y + p.z * sun.z);
          const day = 0.25 + 0.75 * lit;
          if (dots[i].land) {
            ctx.fillStyle = `rgba(${90 + lit * 60 | 0},${150 + lit * 60 | 0},${170 + lit * 40 | 0},${0.5 * day + 0.15})`;
            ctx.fillRect(sx - 0.9, sy - 0.9, 1.8, 1.8);
          } else {
            ctx.fillStyle = `rgba(40,70,100,${0.12 * day + 0.04})`;
            ctx.fillRect(sx - 0.7, sy - 0.7, 1.4, 1.4);
          }
        }

        // ---- graticule ----
        ctx.lineWidth = 1;
        ctx.strokeStyle = 'rgba(120,170,210,0.10)';
        for (let latd = -75; latd <= 75; latd += 15) {
          ctx.beginPath(); let started = false;
          for (let lond = 0; lond <= 360; lond += 6) {
            const la = latd * DEG, lo = lond * DEG;
            const p = rot({ x: Math.cos(la) * Math.sin(lo), y: Math.sin(la), z: Math.cos(la) * Math.cos(lo) }, yaw);
            if (p.z > 0) {
              const sx = cx + p.x * R, sy = cy - p.y * R;
              if (!started) { ctx.moveTo(sx, sy); started = true; } else ctx.lineTo(sx, sy);
            } else started = false;
          }
          ctx.stroke();
        }
        for (let lond = 0; lond < 360; lond += 15) {
          ctx.beginPath(); let started = false;
          for (let latd = -90; latd <= 90; latd += 4) {
            const la = latd * DEG, lo = lond * DEG;
            const p = rot({ x: Math.cos(la) * Math.sin(lo), y: Math.sin(la), z: Math.cos(la) * Math.cos(lo) }, yaw);
            if (p.z > 0) {
              const sx = cx + p.x * R, sy = cy - p.y * R;
              if (!started) { ctx.moveTo(sx, sy); started = true; } else ctx.lineTo(sx, sy);
            } else started = false;
          }
          ctx.stroke();
        }

        // ---- limb ----
        ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU);
        ctx.strokeStyle = 'rgba(120,190,235,0.5)'; ctx.lineWidth = 1.2; ctx.stroke();

        // ---- satellites + orbits ----
        const pool = poolRef.current!;
        const maxN = st.maxObjects || 140;
        const showDebris = st.showDebris !== false;
        const trails = st.showTrails !== false;
        const classes = st.orbitClasses || { LEO: true, MEO: true, GEO: true, HEO: true, SSO: true, UNKNOWN: true };
        const selId = st.selected;
        const highlightIds = st.highlightIds || [];

        let shown = 0;
        const hits: HitEntry[] = [];

        const orbitColor = (o: OrbitalEntry, alpha: number) => {
          if (highlightIds.includes(o.ref.id)) return `rgba(232,116,59,${alpha * 1.4})`;
          return `rgba(120,150,180,${alpha})`;
        };

        function satPos(o: OrbitalEntry, ph: number): Vec3 {
          // orbital plane: circle of radius r in plane, then inclination (rotX) + raan (rotY)
          const x = Math.cos(ph) * o.r, y = Math.sin(ph) * o.r, z = 0;
          // inclination about X axis
          const y1 = y * Math.cos(o.inc) - z * Math.sin(o.inc);
          const z1 = y * Math.sin(o.inc) + z * Math.cos(o.inc);
          // raan about Y
          const x2 = x * Math.cos(o.raan) + z1 * Math.sin(o.raan);
          const z2 = -x * Math.sin(o.raan) + z1 * Math.cos(o.raan);
          return rot({ x: x2, y: y1, z: z2 }, yaw);
        }

        for (let i = 0; i < pool.length && shown < maxN; i++) {
          const o = pool[i];
          const hi = highlightIds.includes(o.ref.id);
          if (!hi && !classes[o.orbit]) continue;
          if (!hi && !showDebris && (o.type === 'Debris' || o.type === 'Unknown')) continue;
          shown++;
          const ph = o.phase + tRef.current * o.speed * 0.6;
          const sel = selId === o.ref.id;

          // orbit ring (only for selected/highlight or sparse to avoid clutter)
          if (sel || hi || (st.showOrbits && i % 3 === 0)) {
            ctx.beginPath(); let started = false;
            for (let a = 0; a <= TAU + 0.1; a += 0.12) {
              const p = satPos(o, a);
              const sx = cx + p.x * R, sy = cy - p.y * R;
              const behind = p.z < 0 && Math.hypot(p.x, p.y) < 1;
              ctx.globalAlpha = behind ? 0.12 : 0.4;
              if (!started) { ctx.moveTo(sx, sy); started = true; } else ctx.lineTo(sx, sy);
            }
            ctx.globalAlpha = 1;
            ctx.strokeStyle = sel ? 'rgba(120,210,240,0.85)' : orbitColor(o, 0.3);
            ctx.lineWidth = sel ? 1.4 : 1; ctx.stroke();
          }

          // trail
          if (trails && (o.type !== 'Debris' || hi)) {
            for (let k = 1; k <= 5; k++) {
              const p = satPos(o, ph - k * 0.04);
              if (p.z < -0.2 && Math.hypot(p.x, p.y) < 1) continue;
              const sx = cx + p.x * R, sy = cy - p.y * R;
              ctx.globalAlpha = 0.18 * (1 - k / 6);
              ctx.fillStyle = hi ? 'rgba(232,116,59,1)' : 'rgba(120,200,235,1)';
              ctx.fillRect(sx - 0.8, sy - 0.8, 1.6, 1.6);
            }
            ctx.globalAlpha = 1;
          }

          // satellite marker
          const p = satPos(o, ph);
          const occluded = p.z < 0 && Math.hypot(p.x, p.y) < 1; // behind the earth
          const sx = cx + p.x * R, sy = cy - p.y * R;
          if (!occluded) hits.push({ id: o.ref.id, sx, sy, o });
          let col: string, size: number;
          if (hi) { col = 'rgba(232,116,59,1)'; size = 2.6; }
          else if (o.type === 'Debris') { col = 'rgba(140,155,175,0.8)'; size = 1.3; }
          else if (o.type === 'Unknown') { col = 'rgba(160,170,185,0.65)'; size = 1.2; }
          else if (o.risk > 0.6) { col = 'rgba(232,116,59,0.9)'; size = 2.1; }
          else { col = 'rgba(120,210,240,0.95)'; size = 1.9; }
          ctx.globalAlpha = occluded ? 0.22 : 1;
          if (sel) {
            ctx.beginPath(); ctx.arc(sx, sy, 6, 0, TAU);
            ctx.strokeStyle = 'rgba(150,225,250,0.9)'; ctx.lineWidth = 1.4; ctx.stroke();
            ctx.beginPath(); ctx.arc(sx, sy, 10 + Math.sin(now / 200) * 1.5, 0, TAU);
            ctx.strokeStyle = 'rgba(150,225,250,0.3)'; ctx.lineWidth = 1; ctx.stroke();
          }
          if (hi && !occluded) {
            const pr = 4 + (Math.sin(now / 260 + i) + 1) * 3;
            ctx.beginPath(); ctx.arc(sx, sy, pr, 0, TAU);
            ctx.strokeStyle = `rgba(232,116,59,${0.6 - pr / 30})`; ctx.lineWidth = 1.2; ctx.stroke();
          }
          ctx.beginPath(); ctx.arc(sx, sy, size, 0, TAU); ctx.fillStyle = col; ctx.fill();
          ctx.globalAlpha = 1;
        }

        hitRef.current = hits;
        if (st.onCount && shown !== lastCount) { lastCount = shown; st.onCount(shown); }

      } catch { /* keep loop alive */ }
      rafRef.current = requestAnimationFrame(frame);
    }
    frame(performance.now()); // immediate synchronous first paint

    // ---- interaction ----
    function onClick(e: MouseEvent) {
      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left, my = e.clientY - rect.top;
      let best: HitEntry | null = null, bd = 14;
      for (const h of hitRef.current) {
        const d = Math.hypot(h.sx - mx, h.sy - my);
        if (d < bd) { bd = d; best = h; }
      }
      const st = stateRef.current;
      if (best && st.onSelect) st.onSelect(best.o.ref);
      else if (st.onSelect && !best) st.onSelect(null);
    }
    function onMove(e: MouseEvent) {
      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left, my = e.clientY - rect.top;
      let hovering = false;
      for (const h of hitRef.current) { if (Math.hypot(h.sx - mx, h.sy - my) < 12) { hovering = true; break; } }
      canvas.style.cursor = hovering ? 'pointer' : 'grab';
    }
    canvas.addEventListener('click', onClick);
    canvas.addEventListener('mousemove', onMove);

    return () => {
      cancelAnimationFrame(rafRef.current);
      ro.disconnect();
      canvas.removeEventListener('click', onClick);
      canvas.removeEventListener('mousemove', onMove);
    };
  }, []);

  return (
    <div ref={wrap} style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}>
      <div className="globe-stars" />
      <canvas ref={cvs} style={{ position: 'absolute', inset: 0, display: 'block' }} />
    </div>
  );
}
