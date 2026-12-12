import { useEffect, useRef } from 'preact/hooks';
import { prefs } from '../data/prefs';

/**
 * VEDA's permanent signature: sunlight through a window with floating dust.
 * - The beam angle follows the real time of day (morning → evening).
 * - Dust brightens only inside the beam, like real dust.
 * - Particle count scales with screen area and device cores; drawing pauses
 *   when the tab is hidden; reduced motion freezes the dust in place.
 */
function beamGeometry(d = new Date()) {
  const h = d.getHours() + d.getMinutes() / 60;
  const t = Math.min(1, Math.max(0, (h - 6) / 14)); // 06:00 → 20:00
  return { angle: -34 + t * 16, leftVw: -14 + t * 20, sunX: 8 + t * 30 };
}

export function Atmosphere() {
  const ref = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const root = ref.current!;
    const applyGeom = () => {
      const g = beamGeometry();
      root.style.setProperty('--beam-angle', g.angle + 'deg');
      root.style.setProperty('--beam-left', g.leftVw + 'vw');
      root.style.setProperty('--sun-x', g.sunX + '%');
      return g;
    };
    let geom = applyGeom();
    const geomTimer = setInterval(() => (geom = applyGeom()), 5 * 60 * 1000);

    const c = canvas.current!;
    const ctx = c.getContext('2d');
    if (!ctx) return () => clearInterval(geomTimer);
    const reduced = () => prefs.value.motion === 'reduce' || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let W = 0, H = 0, dpr = 1;
    type P = { x: number; y: number; r: number; vx: number; vy: number; ph: number; tw: number };
    let parts: P[] = [];
    const seed = () => {
      dpr = Math.min(1.5, window.devicePixelRatio || 1);
      W = window.innerWidth; H = window.innerHeight;
      c.width = Math.round(W * dpr); c.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const cores = (navigator as any).hardwareConcurrency || 4;
      const area = (W * H) / (1440 * 900);
      const n = Math.round(Math.max(14, Math.min(60, 46 * area * (cores >= 8 ? 1 : cores >= 4 ? 0.8 : 0.5))));
      parts = Array.from({ length: n }, () => ({
        x: Math.random() * W, y: Math.random() * H,
        r: 0.6 + Math.random() * 1.9,
        vx: (Math.random() - 0.3) * 0.12, vy: (Math.random() - 0.5) * 0.08 - 0.03,
        ph: Math.random() * Math.PI * 2, tw: 0.4 + Math.random() * 0.8,
      }));
    };
    seed();

    const sunColor = () => getComputedStyle(document.documentElement).getPropertyValue('--sun').trim() || '#FFE4BE';
    const strength = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sun-strength')) || 0.5;
    let col = sunColor(), str = strength();
    const refreshColors = () => { col = sunColor(); str = strength(); };
    const colorTimer = setInterval(refreshColors, 1500);

    const brightness = (x: number, y: number) => {
      const a = (-geom.angle * Math.PI) / 180;
      const bw = W * (W < 768 ? 1.3 : 0.72);
      const ox = (geom.leftVw / 100) * W + 0.42 * bw * Math.cos(a);
      const oy = -0.3 * H - 0.42 * bw * Math.sin(a);
      const dx = Math.sin(a), dy = Math.cos(a);
      const px = x - ox, py = y - oy;
      const dist = Math.abs(px * dy - py * dx);
      const along = px * dx + py * dy;
      const fall = Math.max(0, 1 - along / (H * 1.25));
      return Math.exp(-Math.pow(dist / (bw * 0.24), 2)) * fall;
    };

    let last = 0, raf = 0, running = true;
    const draw = (t: number, move: boolean) => {
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = col;
      for (const p of parts) {
        if (move) {
          p.x += p.vx + Math.sin(t / 4000 + p.ph) * 0.05;
          p.y += p.vy + Math.cos(t / 5200 + p.ph) * 0.04;
          if (p.x < -10) p.x = W + 10; if (p.x > W + 10) p.x = -10;
          if (p.y < -10) p.y = H + 10; if (p.y > H + 10) p.y = -10;
        }
        const b = brightness(p.x, p.y);
        const twinkle = 0.65 + 0.35 * Math.sin(t / (900 / p.tw) + p.ph);
        const alpha = Math.min(0.9, (0.05 + b * 0.85 * twinkle) * (0.35 + str));
        if (alpha < 0.03) continue;
        ctx.globalAlpha = alpha;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * (0.8 + b * 0.5), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    };
    const loop = (t: number) => {
      if (!running) return;
      raf = requestAnimationFrame(loop);
      if (t - last < 33) return; // ~30 fps is plenty for drifting dust
      last = t;
      draw(t, true);
    };
    const start = () => {
      cancelAnimationFrame(raf);
      if (reduced()) { running = false; draw(performance.now(), false); return; }
      running = true; raf = requestAnimationFrame(loop);
    };
    start();
    const onVis = () => (document.hidden ? (running = false, cancelAnimationFrame(raf)) : start());
    let rt: any;
    const onResize = () => { clearTimeout(rt); rt = setTimeout(() => { seed(); start(); }, 150); };
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const unsub = prefs.subscribe(() => { refreshColors(); start(); });
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('resize', onResize);
    mq.addEventListener?.('change', start);
    return () => {
      running = false; cancelAnimationFrame(raf); clearInterval(geomTimer); clearInterval(colorTimer); unsub();
      document.removeEventListener('visibilitychange', onVis); window.removeEventListener('resize', onResize); mq.removeEventListener?.('change', start);
    };
  }, []);

  return (
    <div class="atmos" ref={ref} aria-hidden="true">
      <div class="atmos__wash" />
      <div class="atmos__beam" />
      <div class="atmos__beam atmos__beam--core" />
      <div class="atmos__window" />
      <canvas class="atmos__dust" ref={canvas} />
    </div>
  );
}
