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
}

export const THEMES: Theme[] = [
  {
    id: 'pink-neo', name: 'Pink Neo', description: 'Blush, cream and rosewood — the original VEDA.',
    bg: '#F7EFEA', bg2: '#F2E3DE', surface: '#FFF9F6', surfaceSunk: '#F3E6E1', ink: '#3A2A2E', inkMuted: '#76606A',
    accent: '#D9A6AD', accentStrong: '#9E5463', onAccent: '#FFFFFF', blush: '#F0D5D3', line: 'rgba(58,42,46,0.11)',
    sun: '#FFE4BE', sunStrength: 0.55, shadow: '58,42,46', success: '#5F8A6B', warn: '#B07B30', danger: '#B3495A',
  },
  {
    id: 'linen-sage', name: 'Linen Sage', description: 'Oat linen, sage and olive ink.',
    bg: '#F3F0E7', bg2: '#E9E6D9', surface: '#FCFBF6', surfaceSunk: '#ECE9DD', ink: '#2F3429', inkMuted: '#666B5C',
    accent: '#A9B99A', accentStrong: '#566B47', onAccent: '#FFFFFF', blush: '#DCE3D0', line: 'rgba(47,52,41,0.12)',
    sun: '#FFEBC0', sunStrength: 0.5, shadow: '47,52,41', success: '#527A55', warn: '#A77A2D', danger: '#A84C4C',
  },
  {
    id: 'morning-fog', name: 'Morning Fog', description: 'Cool grey-blue and slate.',
    bg: '#EEF1F4', bg2: '#E2E7EC', surface: '#FAFBFC', surfaceSunk: '#E6EAEF', ink: '#26303A', inkMuted: '#5E6B78',
    accent: '#A9BCCF', accentStrong: '#3F5F7F', onAccent: '#FFFFFF', blush: '#D6E0EA', line: 'rgba(38,48,58,0.12)',
    sun: '#FFF1D6', sunStrength: 0.45, shadow: '38,48,58', success: '#4F7F68', warn: '#A07428', danger: '#A64B57',
  },
  {
    id: 'sandstone', name: 'Sandstone', description: 'Warm beige and terracotta.',
    bg: '#F5EDE2', bg2: '#EDE0CF', surface: '#FFFAF3', surfaceSunk: '#EEE3D4', ink: '#3B2C22', inkMuted: '#75614F',
    accent: '#D8A887', accentStrong: '#9A5232', onAccent: '#FFFFFF', blush: '#EFD7C3', line: 'rgba(59,44,34,0.12)',
    sun: '#FFDDAA', sunStrength: 0.55, shadow: '59,44,34', success: '#5E8458', warn: '#A9742A', danger: '#AD4A3E',
  },
  {
    id: 'evening', name: 'Evening', dark: true, description: 'Warm charcoal with a low amber beam.',
    bg: '#1F1A1B', bg2: '#262021', surface: '#2B2425', surfaceSunk: '#231D1E', ink: '#F1E6E3', inkMuted: '#B9A8A6',
    accent: '#8F5D66', accentStrong: '#E3A3AE', onAccent: '#2A1E20', blush: '#3C2E30', line: 'rgba(241,230,227,0.10)',
    sun: '#FFC98A', sunStrength: 0.28, shadow: '0,0,0', success: '#8DBB97', warn: '#E0B067', danger: '#EC8A97',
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
  if (c.bg) { t.bg = c.bg; t.bg2 = mix(c.bg, base.ink, 0.04); }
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
