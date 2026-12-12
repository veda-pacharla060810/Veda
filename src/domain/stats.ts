import { addDays, diffDays, startOfWeek, weekday } from './dates';

export interface HabitLike {
  freq: 'daily' | 'weekly' | 'days';
  timesPerWeek?: number;   // weekly: N times per week
  days?: number[];         // 'days': specific weekdays
  startDate?: string;
}

export function isDue(h: HabitLike, key: string) {
  if (h.startDate && key < h.startDate) return false;
  if (h.freq === 'days') return (h.days || []).includes(weekday(key));
  return true;
}

/**
 * Current streak. Daily/days habits count consecutive due days that were done
 * (today may still be open). Weekly habits count consecutive weeks that met the target.
 */
export function currentStreak(h: HabitLike, done: Set<string>, today: string, weekStart = 1): number {
  if (h.freq === 'weekly') {
    const target = Math.max(1, h.timesPerWeek || 1);
    let ws = startOfWeek(today, weekStart);
    const countWeek = (s: string) => Array.from({ length: 7 }, (_, i) => addDays(s, i)).filter((k) => done.has(k)).length;
    let streak = countWeek(ws) >= target ? 1 : 0;
    ws = addDays(ws, -7);
    for (let i = 0; i < 520; i++, ws = addDays(ws, -7)) {
      if (h.startDate && addDays(ws, 6) < h.startDate) break;
      if (countWeek(ws) >= target) streak++;
      else break;
    }
    return streak;
  }
  let streak = 0;
  let k = today;
  if (!done.has(k)) k = addDays(k, -1); // today not done yet doesn't break the streak
  for (let i = 0; i < 3650; i++, k = addDays(k, -1)) {
    if (h.startDate && k < h.startDate) break;
    if (!isDue(h, k)) continue;
    if (done.has(k)) streak++;
    else break;
  }
  return streak;
}

export function longestStreak(h: HabitLike, doneKeys: string[]): number {
  if (h.freq === 'weekly') return 0;
  const sorted = [...new Set(doneKeys)].sort();
  if (!sorted.length) return 0;
  let best = 0, run = 0;
  let k = sorted[0];
  const set = new Set(sorted);
  const end = sorted[sorted.length - 1];
  for (let i = 0; k <= end && i < 36500; i++, k = addDays(k, 1)) {
    if (!isDue(h, k)) continue;
    if (set.has(k)) { run++; best = Math.max(best, run); } else run = 0;
  }
  return best;
}

/**
 * Period estimate: average gap between recorded start dates (last 6 cycles).
 * Needs at least 2 records. Always shown labeled as an estimate.
 */
export function periodEstimate(starts: string[]): { avgCycle: number; next: string; basedOn: number } | null {
  const s = [...new Set(starts)].sort();
  if (s.length < 2) return null;
  const gaps = s.slice(1).map((k, i) => diffDays(s[i], k)).filter((g) => g > 0 && g < 120).slice(-6);
  if (!gaps.length) return null;
  const avg = Math.round(gaps.reduce((a, b) => a + b, 0) / gaps.length);
  return { avgCycle: avg, next: addDays(s[s.length - 1], avg), basedOn: gaps.length };
}
