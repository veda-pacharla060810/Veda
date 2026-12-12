import { useEffect, useRef } from 'preact/hooks';
import { prefs } from '../data/prefs';

/**
 * VEDA's permanent signature: a sunlit room.
 *
 * Layers, back to front:
 *   room      warm wall tone + soft vignette
 *   bloom     the glow around the window the light comes through
 *   rays      soft light shafts crossing the room
 *   window    the window's light projected onto the wall, with mullion shadows
 *   leaves    dappled shadows of a plant on the sill, swaying slowly
 *   dust      near specks and soft distant motes, bright only inside the light
 *   grain     a fine paper texture
 * The same geometry drives every layer, and follows the real time of day.
 * A separate LightVeil lays the beam over the interface so surfaces catch it.
 */
export interface Geom { sx: number; sy: number; theta: number; px: number; py: number; pw: number; ph: number; W: number; H: number }

export function computeGeom(W: number, H: number, d = new Date()): Geom {
  const h = d.getHours() + d.getMinutes() / 60;
  const t = Math.min(1, Math.max(0, (h - 6) / 14)); // 06:00 → 20:00
  const mobile = W < 768;
  const theta = (mobile ? 24 : 34) - t * 12; // angle of the light from vertical, degrees
  const sx = W * (mobile ? 0.05 : 0.08 + t * 0.22);
  const sy = -H * 0.18;
  const rad = (theta * Math.PI) / 180;
  const reach = H * (mobile ? 0.62 : 0.78);
  return {
    sx, sy, theta,
    px: sx + Math.sin(rad) * reach, py: sy + Math.cos(rad) * reach,
    pw: mobile ? W * 0.95 : Math.min(860, W * 0.46), ph: mobile ? H * 0.42 : Math.min(640, H * 0.66), W, H,
  };
}

export function applyGeom(el: HTMLElement, g: Geom) {
  el.style.setProperty('--src-x', g.sx + 'px');
  el.style.setProperty('--src-y', g.sy + 'px');
  el.style.setProperty('--ray-rot', -g.theta + 'deg');
  el.style.setProperty('--patch-x', g.px + 'px');
  el.style.setProperty('--patch-y', g.py + 'px');
  el.style.setProperty('--patch-w', g.pw + 'px');
  el.style.setProperty('--patch-h', g.ph + 'px');
  el.style.setProperty('--patch-skew', -g.theta * 0.55 + 'deg');
}

const isReduced = () => prefs.value.motion === 'reduce' || window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function leafCluster(cx: number, cy: number, angle: number, count: number, spread: number, size: number, seed: number) {
  // deterministic little branch of rounded leaves fanning out along a stem
  const out: any[] = [];
  let r = seed;
  const rnd = () => ((r = (r * 9301 + 49297) % 233280) / 233280);
  for (let i = 0; i < count; i++) {
    const t = i / Math.max(1, count - 1);
    const a = (angle * Math.PI) / 180;
    const x = cx + Math.cos(a) * spread * t + (rnd() - 0.5) * 18;
    const y = cy - Math.sin(a) * spread * t + (rnd() - 0.5) * 18;
    const side = i % 2 ? 1 : -1;
    const rot = -angle + side * (35 + rnd() * 25);
    const s = size * (0.75 + rnd() * 0.45) * (1 - t * 0.35);
    out.push(<path d={`M0 0 C ${s * 0.35} ${-s * 0.42}, ${s * 0.95} ${-s * 0.4}, ${s * 1.25} 0 C ${s * 0.95} ${s * 0.4}, ${s * 0.35} ${s * 0.42}, 0 0 Z`} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${rot.toFixed(1)})`} />);
  }
  return out;
}

function Leaves() {
  // a sprig of rounded leaves on the sill; blurred once inside the SVG so they read as soft shadows
  return (
    <svg class="atmos__leaves" viewBox="0 0 600 600" aria-hidden="true">
      <defs><filter id="leafblur" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="4.5" /></filter></defs>
      <g filter="url(#leafblur)" fill="currentColor" stroke="currentColor" stroke-linecap="round">
        <path d="M30 600 Q 150 430 330 300" stroke-width="2.4" fill="none" />
        <path d="M150 600 Q 280 500 470 440" stroke-width="2" fill="none" />
        <path d="M200 470 Q 230 360 260 250" stroke-width="1.8" fill="none" />
        <g stroke="none">
          {leafCluster(60, 560, 52, 9, 300, 70, 7)}
          {leafCluster(170, 585, 22, 7, 300, 60, 21)}
          {leafCluster(205, 470, 78, 6, 210, 52, 42)}
        </g>
      </g>
    </svg>
  );
}

export function Atmosphere() {
  const ref = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const root = ref.current!;
    let geom = computeGeom(window.innerWidth, window.innerHeight);
    applyGeom(root, geom);
    document.documentElement.style.setProperty('--light-angle', 180 - geom.theta + 'deg');

    const c = canvas.current!;
    const ctx = c.getContext('2d');
    let W = 0, H = 0, dpr = 1;
    type P = { x: number; y: number; r: number; vx: number; vy: number; ph: number; tw: number; mote: boolean; depth: number };
    let parts: P[] = [];
    const sprites = new Map<string, HTMLCanvasElement>();
    let col = '#FFE3C2', str = 0.55, dark = false;
    const readColors = () => {
      const cs = getComputedStyle(document.documentElement);
      col = cs.getPropertyValue('--sun').trim() || col;
      str = parseFloat(cs.getPropertyValue('--sun-strength')) || 0.55;
      dark = document.documentElement.dataset.dark === '1';
      sprites.clear();
    };
    readColors();

    // pre-rendered soft sprites: cheap to draw, look like out-of-focus light
    const sprite = (r: number, soft: boolean) => {
      const key = `${Math.round(r * 2)}:${soft}`;
      let s = sprites.get(key);
      if (s) return s;
      s = document.createElement('canvas');
      const size = Math.ceil(r * 4 + 4);
      s.width = s.height = size;
      const g = s.getContext('2d')!;
      const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
      const core = dark ? col : '#FFFFFF';
      grad.addColorStop(0, core);
      grad.addColorStop(soft ? 0.25 : 0.35, col);
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grad;
      g.beginPath(); g.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2); g.fill();
      sprites.set(key, s);
      return s;
    };

    const seed = () => {
      dpr = Math.min(1.5, window.devicePixelRatio || 1);
      W = window.innerWidth; H = window.innerHeight;
      if (!ctx) return;
      c.width = Math.round(W * dpr); c.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const cores = (navigator as any).hardwareConcurrency || 4;
      const area = (W * H) / (1440 * 900);
      const scale = cores >= 8 ? 1 : cores >= 4 ? 0.8 : 0.5;
      const specks = Math.round(Math.max(16, Math.min(70, 60 * area * scale)));
      const motes = Math.round(Math.max(4, Math.min(16, 12 * area * scale)));
      parts = [
        ...Array.from({ length: specks }, () => ({ mote: false, r: 0.5 + Math.random() * 1.4, depth: 0.6 + Math.random() * 0.4 })),
        ...Array.from({ length: motes }, () => ({ mote: true, r: 3 + Math.random() * 6, depth: 0.25 + Math.random() * 0.3 })),
      ].map((p) => ({ ...p, x: Math.random() * W, y: Math.random() * H, vx: (Math.random() - 0.35) * 0.1 * p.depth, vy: (Math.random() - 0.55) * 0.07 * p.depth, ph: Math.random() * Math.PI * 2, tw: 0.4 + Math.random() * 0.8 }));
    };
    seed();

    // how much sunlight reaches a point: inside the shaft, strongest on its axis
    const light = (x: number, y: number) => {
      const rad = (geom.theta * Math.PI) / 180;
      const dx = Math.sin(rad), dy = Math.cos(rad);
      const px = x - geom.sx, py = y - geom.sy;
      const along = px * dx + py * dy;
      if (along < 0) return 0;
      const across = Math.abs(px * dy - py * dx);
      const width = geom.pw * 0.62 + along * 0.18;
      const shaft = Math.exp(-Math.pow(across / width, 2) * 2.2);
      const fall = Math.max(0, 1 - along / (geom.H * 1.5));
      return shaft * (0.35 + 0.65 * fall);
    };

    let last = 0, raf = 0, running = true;
    const draw = (t: number, move: boolean) => {
      if (!ctx) return;
      ctx.clearRect(0, 0, W, H);
      for (const p of parts) {
        if (move) {
          p.x += p.vx + Math.sin(t / 5200 + p.ph) * 0.06 * p.depth;
          p.y += p.vy + Math.cos(t / 6400 + p.ph) * 0.05 * p.depth;
          if (p.x < -20) p.x = W + 20; if (p.x > W + 20) p.x = -20;
          if (p.y < -20) p.y = H + 20; if (p.y > H + 20) p.y = -20;
        }
        const b = light(p.x, p.y);
        const twinkle = 0.6 + 0.4 * Math.sin(t / (1000 / p.tw) + p.ph);
        let a = p.mote ? b * 0.32 * (0.7 + 0.3 * twinkle) : (0.03 + b * 0.95 * twinkle);
        a *= 0.45 + str;
        if (a < 0.025) continue;
        const r = p.mote ? p.r : p.r * (0.9 + b * 0.6);
        const s = sprite(r, p.mote);
        ctx.globalAlpha = Math.min(0.95, a);
        ctx.drawImage(s, p.x - s.width / 2, p.y - s.height / 2);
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
      root.dataset.still = isReduced() ? '1' : '0';
      if (isReduced()) { running = false; draw(performance.now(), false); return; }
      running = true; raf = requestAnimationFrame(loop);
    };
    start();

    const regeom = () => {
      geom = computeGeom(window.innerWidth, window.innerHeight);
      applyGeom(root, geom);
      document.documentElement.style.setProperty('--light-angle', 180 - geom.theta + 'deg');
      window.dispatchEvent(new CustomEvent('veda:light', { detail: geom }));
    };
    const geomTimer = setInterval(regeom, 5 * 60 * 1000);
    const colorTimer = setInterval(readColors, 2000);
    const onVis = () => (document.hidden ? (running = false, cancelAnimationFrame(raf)) : start());
    let rt: any;
    const onResize = () => { clearTimeout(rt); rt = setTimeout(() => { regeom(); seed(); start(); }, 150); };
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const unsub = prefs.subscribe(() => { setTimeout(() => { readColors(); start(); }, 50); });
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
      <div class="atmos__room" />
      <div class="atmos__bloom" />
      <div class="atmos__rays"><i /><i /><i /><i /></div>
      <div class="atmos__window"><div class="atmos__pane" /></div>
      <div class="atmos__leafwrap"><Leaves /></div>
      <canvas class="atmos__dust" ref={canvas} />
      <div class="atmos__grain" />
    </div>
  );
}

/** The same sunlight, laid over the interface so cards and text visibly catch it. */
export function LightVeil() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const set = () => ref.current && applyGeom(ref.current, computeGeom(window.innerWidth, window.innerHeight));
    set();
    const on = () => set();
    window.addEventListener('resize', on);
    window.addEventListener('veda:light', on);
    return () => { window.removeEventListener('resize', on); window.removeEventListener('veda:light', on); };
  }, []);
  return <div class="veil" ref={ref} aria-hidden="true"><i class="veil__beam" /><i class="veil__glow" /><i class="veil__mullions" /></div>;
}
