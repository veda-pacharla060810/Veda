import { prefs } from '../data/prefs';
import { effect } from '../lib/signal';

/**
 * A theme only changes colour tokens. Type, spacing, shape and the sunlight
 * atmosphere are fixed (the atmosphere just takes each theme's sun tint).
 */
export interface Theme {
  id: string; name: string; dark?: boolean; description: string;
  bg: string; bg2: string; surface: string; surfaceSunk: string; ink: string; inkMuted: string;
  accent: string; accentStrong: string; onAccent: string; blush: string; line: string;
  sun: string; sunStrength: number; shadow: string;
  success: string; warn: string; danger: string;
  room: string; peach: string; champagne: string; plum: string; taupe: string;
}

export const THEMES: Theme[] = [
  {
    id: 'pink-neo', name: 'Pink Neo', description: 'Warm ivory, blush, dusty rose and rosewood — the original VEDA.',
    bg: '#F8F1EA', bg2: '#EFE2D8', room: '#EFE3DA', surface: '#FFFAF6', surfaceSunk: '#F4E8E2', ink: '#3A2A30', inkMuted: '#7E676D',
    accent: '#D6A3A9', accentStrong: '#8F4D5B', onAccent: '#FFFFFF', blush: '#F3DCD8', line: 'rgba(58,42,48,0.12)',
    sun: '#FFE3C2', sunStrength: 0.6, shadow: '74,46,52', success: '#5F8A6B', warn: '#A8763A', danger: '#A9485A',
    peach: '#F5CDB8', champagne: '#EADAC5', plum: '#6E4A5E', taupe: '#9C877C',
  },
  {
    id: 'linen-sage', name: 'Linen Sage', description: 'Oat linen, sage leaves and olive ink.',
    bg: '#F4F1E8', bg2: '#E8E4D6', room: '#E9E5D8', surface: '#FCFBF5', surfaceSunk: '#ECE9DD', ink: '#2F3429', inkMuted: '#666B5C',
    accent: '#B3C2A4', accentStrong: '#566B47', onAccent: '#FFFFFF', blush: '#DDE4D2', line: 'rgba(47,52,41,0.12)',
    sun: '#FFEBC4', sunStrength: 0.55, shadow: '47,52,41', success: '#527A55', warn: '#A77A2D', danger: '#A84C4C',
    peach: '#EAD9BC', champagne: '#E5DCC6', plum: '#5A5A44', taupe: '#8F8A75',
  },
  {
    id: 'morning-fog', name: 'Morning Fog', description: 'Cool grey-blue mornings and slate.',
    bg: '#EFF1F3', bg2: '#E2E6EA', room: '#E3E7EB', surface: '#FAFBFC', surfaceSunk: '#E7EBEF', ink: '#26303A', inkMuted: '#5E6B78',
    accent: '#AFC0D0', accentStrong: '#3F5F7F', onAccent: '#FFFFFF', blush: '#D8E1EA', line: 'rgba(38,48,58,0.12)',
    sun: '#FFF1D8', sunStrength: 0.5, shadow: '38,48,58', success: '#4F7F68', warn: '#A07428', danger: '#A64B57',
    peach: '#F1E2D2', champagne: '#E3E0DA', plum: '#4D5670', taupe: '#8A8F98',
  },
  {
    id: 'sandstone', name: 'Sandstone', description: 'Warm sand, terracotta and late sun.',
    bg: '#F6EEE3', bg2: '#ECDFCD', room: '#EDE1D1', surface: '#FFFAF3', surfaceSunk: '#EFE4D5', ink: '#3B2C22', inkMuted: '#75614F',
    accent: '#D9AB8A', accentStrong: '#9A5232', onAccent: '#FFFFFF', blush: '#F0D9C5', line: 'rgba(59,44,34,0.12)',
    sun: '#FFDCA8', sunStrength: 0.6, shadow: '59,44,34', success: '#5E8458', warn: '#A9742A', danger: '#AD4A3E',
    peach: '#F3C9A6', champagne: '#E8D7BE', plum: '#6B4636', taupe: '#97806A',
  },
  {
    id: 'evening', name: 'Evening', dark: true, description: 'Warm charcoal and a low amber sun.',
    bg: '#1F1A1B', bg2: '#262021', room: '#1B1617', surface: '#2B2425', surfaceSunk: '#231D1E', ink: '#F1E6E3', inkMuted: '#B9A8A6',
    accent: '#8F5D66', accentStrong: '#E3A3AE', onAccent: '#2A1E20', blush: '#3C2E30', line: 'rgba(241,230,227,0.10)',
    sun: '#FFC98A', sunStrength: 0.34, shadow: '0,0,0', success: '#8DBB97', warn: '#E0B067', danger: '#EC8A97',
    peach: '#5B3F37', champagne: '#3A302A', plum: '#C9A2B6', taupe: '#A08E86',
  },
];

export const themeById = (id: string) => THEMES.find((t) => t.id === id) || THEMES[0];

function hexToRgb(hex: string) {
  const h = hex.replace('#', '');
  const v = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  return [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16));
}
function luminance(hex: string) {
  const [r, g, b] = hexToRgb(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a: string, b: string) {
  try {
    const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (l1 + 0.05) / (l2 + 0.05);
  } catch {
    return 21;
  }
}

export function resolvedTheme(): Theme {
  const p = prefs.value;
  let base = themeById(p.theme);
  if (p.appearance === 'dark' && !base.dark) base = themeById('evening');
  if (p.appearance === 'auto' && window.matchMedia?.('(prefers-color-scheme: dark)').matches && !base.dark) base = themeById('evening');
  const c = p.custom || {};
  const t = { ...base };
  if (c.accent) { t.accentStrong = c.accent; t.accent = mix(c.accent, base.bg, 0.45); t.onAccent = contrast(c.accent, '#FFFFFF') >= 4.5 ? '#FFFFFF' : '#1d1416'; }
  if (c.bg) { t.bg = c.bg; t.bg2 = mix(c.bg, base.ink, 0.04); t.room = mix(c.bg, base.ink, 0.05); }
  if (c.surface) { t.surface = c.surface; t.surfaceSunk = mix(c.surface, base.ink, 0.05); }
  if (c.ink) t.ink = c.ink;
  return t;
}

function mix(a: string, b: string, w: number) {
  try {
    const A = hexToRgb(a), B = hexToRgb(b);
    return '#' + A.map((v, i) => Math.round(v * (1 - w) + B[i] * w).toString(16).padStart(2, '0')).join('');
  } catch {
    return a;
  }
}

export function applyTheme() {
  const t = resolvedTheme();
  const p = prefs.value;
  const r = document.documentElement;
  const set = (k: string, v: string) => r.style.setProperty(k, v);
  set('--bg', t.bg); set('--bg-2', t.bg2); set('--surface', t.surface); set('--surface-sunk', t.surfaceSunk);
  set('--ink', t.ink); set('--ink-muted', t.inkMuted); set('--accent', t.accent); set('--accent-strong', t.accentStrong);
  set('--on-accent', t.onAccent); set('--blush', t.blush); set('--line', t.line); set('--sun', t.sun);
  set('--sun-strength', String(t.sunStrength * (p.atmosphere === 'soft' ? 0.6 : 1))); set('--shadow-rgb', t.shadow);
  set('--room', t.room); set('--peach', t.peach); set('--champagne', t.champagne); set('--plum', t.plum); set('--taupe', t.taupe);
  set('--success', t.success); set('--warn', t.warn); set('--danger', t.danger);
  set('--text-scale', String(p.textScale || 1));
  r.dataset.dark = t.dark ? '1' : '0';
  r.dataset.density = p.density;
  r.dataset.motion = p.motion;
  r.style.colorScheme = t.dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t.bg);
}

export function initTheme() {
  effect(applyTheme);
  window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);
}
