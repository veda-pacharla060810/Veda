import { kvGet, table, type Row } from '../../data/db';
import { addDays, diffDays, weekday, WEEKDAYS, timeToMin } from '../../domain/dates';

/**
 * Timetable configuration. Nothing is generated automatically: the user
 * defines day names, school days, periods and every time.
 *  weekly   — each weekday has its own slots
 *  rotation — named days (A/B, Day 1–6…) that advance on school days only
 */
export interface TimetableConfig {
  mode: 'weekly' | 'rotation';
  rotationDays: { key: string; name: string }[];
  schoolDays: number[];     // weekdays that are school days
  anchorDate: string;       // a date that is rotation day #1
  skipDates: string[];      // holidays / no-school days (rotation does not advance)
}

export const DEFAULT_TT: TimetableConfig = { mode: 'weekly', rotationDays: [{ key: 'A', name: 'A day' }, { key: 'B', name: 'B day' }], schoolDays: [1, 2, 3, 4, 5], anchorDate: '', skipDates: [] };

export const loadTT = () => kvGet<TimetableConfig>('timetableConfig', DEFAULT_TT);

/** Which timetable day applies on a date (or null if no school). */
export function dayKeyFor(cfg: TimetableConfig, date: string): string | null {
  const wd = weekday(date);
  if (!cfg.schoolDays.includes(wd) || cfg.skipDates.includes(date)) return null;
  if (cfg.mode === 'weekly') return String(wd);
  if (!cfg.anchorDate || !cfg.rotationDays.length) return null;
  const n = cfg.rotationDays.length;
  const skip = new Set(cfg.skipDates);
  const forward = date >= cfg.anchorDate;
  const [a, b] = forward ? [cfg.anchorDate, date] : [date, cfg.anchorDate];
  let count = 0;
  const span = diffDays(a, b);
  if (span > 3660) return null;
  for (let i = 0; i < span; i++) {
    const k = addDays(a, i);
    if (cfg.schoolDays.includes(weekday(k)) && !skip.has(k)) count++;
  }
  const idx = forward ? count % n : (n - (count % n)) % n;
  return cfg.rotationDays[idx]?.key ?? null;
}

export function dayLabel(cfg: TimetableConfig, key: string) {
  if (cfg.mode === 'weekly') return WEEKDAYS[Number(key)];
  return cfg.rotationDays.find((d) => d.key === key)?.name || key;
}

export function dayKeys(cfg: TimetableConfig): string[] {
  if (cfg.mode === 'weekly') return [...cfg.schoolDays].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map(String);
  return cfg.rotationDays.map((d) => d.key);
}

export async function slotsForDate(date: string): Promise<{ key: string | null; slots: Row[] }> {
  const cfg = await loadTT();
  const key = dayKeyFor(cfg, date);
  if (!key) return { key: null, slots: [] };
  const slots = (await table('timetable').where('dayKey').equals(key).toArray()).filter((s) => (s.mode || 'weekly') === cfg.mode);
  return { key, slots: slots.sort((a, b) => timeToMin(a.start) - timeToMin(b.start)) };
}
