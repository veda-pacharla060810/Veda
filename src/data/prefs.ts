import { signal, effect } from '../lib/signal';

/** Lightweight settings, kept in localStorage (never records or files). */
export interface Prefs {
  theme: string;
  custom: { accent?: string; bg?: string; surface?: string; ink?: string };
  appearance: 'light' | 'dark' | 'auto';
  atmosphere: 'soft' | 'standard';
  motion: 'system' | 'reduce';
  density: 'comfortable' | 'balanced' | 'compact';
  textScale: number;
  dateFormat: 'DMY' | 'MDY' | 'YMD';
  timeFormat: '12' | '24';
  weekStart: 0 | 1 | 6;
  currency: string;
  name: string;
  greetingMessage: string;
  backupReminderDays: number;
  lastBackupAt: string | null;
  deadlineSources: string[];
  deadlineHorizonDays: number;
  dayStart: string;
  dayEnd: string;
  mobileBar: string[];
}

export const DEFAULT_PREFS: Prefs = {
  theme: 'pink-neo',
  custom: {},
  appearance: 'light',
  atmosphere: 'standard',
  motion: 'system',
  density: 'balanced',
  textScale: 1,
  dateFormat: 'DMY',
  timeFormat: '12',
  weekStart: 1,
  currency: '',
  name: '',
  greetingMessage: '',
  backupReminderDays: 14,
  lastBackupAt: null,
  deadlineSources: ['tasks', 'assignments', 'exams', 'events', 'projects', 'org'],
  deadlineHorizonDays: 14,
  dayStart: '',
  dayEnd: '',
  mobileBar: ['dashboard', 'calendar', 'tasks', 'planner'],
};

const KEY = 'veda.prefs';

function load(): Prefs {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...DEFAULT_PREFS, ...JSON.parse(raw) };
  } catch {}
  return { ...DEFAULT_PREFS };
}

export const prefs = signal<Prefs>(load());

export function setPrefs(patch: Partial<Prefs>) {
  prefs.value = { ...prefs.value, ...patch };
}

effect(() => {
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs.value));
  } catch {}
});

/** Small UI state (rail collapsed, view modes). */
const UI_KEY = 'veda.ui';
export function uiGet<T>(key: string, fallback: T): T {
  try {
    const o = JSON.parse(localStorage.getItem(UI_KEY) || '{}');
    return key in o ? o[key] : fallback;
  } catch {
    return fallback;
  }
}
export function uiSet(key: string, value: any) {
  try {
    const o = JSON.parse(localStorage.getItem(UI_KEY) || '{}');
    o[key] = value;
    localStorage.setItem(UI_KEY, JSON.stringify(o));
  } catch {}
}

export const isOnboarded = () => localStorage.getItem('veda.onboarded') === '1';
export const markOnboarded = () => localStorage.setItem('veda.onboarded', '1');
