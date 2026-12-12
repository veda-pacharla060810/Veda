/**
 * Date helpers. VEDA stores dates as plain local strings:
 *   date  'YYYY-MM-DD'   (all-day items, due dates)
 *   time  'HH:mm'        (24h, local "wall clock" time)
 * This keeps a 9:00 class at 9:00 and works for any year.
 */
export const pad = (n: number) => String(n).padStart(2, '0');

export const toKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export function parseKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export const todayKey = () => toKey(new Date());

export function isValidKey(key: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return false;
  const [y, m, d] = key.split('-').map(Number);
  return m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m - 1);
}

export const isLeapYear = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

export function daysInMonth(year: number, month0: number): number {
  return [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month0];
}

export function addDays(key: string, n: number): string {
  const d = parseKey(key);
  d.setDate(d.getDate() + n);
  return toKey(d);
}

/** Add months, clamping the day (Jan 31 + 1 month = Feb 28/29). */
export function addMonths(key: string, n: number, keepDay?: number): string {
  const d = parseKey(key);
  const day = keepDay ?? d.getDate();
  const total = d.getFullYear() * 12 + d.getMonth() + n;
  const y = Math.floor(total / 12);
  const m = total - y * 12;
  return `${y}-${pad(m + 1)}-${pad(Math.min(day, daysInMonth(y, m)))}`;
}

const utc = (k: string) => {
  const [y, m, d] = k.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
};
/** Whole days from a to b (b - a). */
export function diffDays(a: string, b: string): number {
  return Math.round((utc(b) - utc(a)) / 86400000);
}

export const weekday = (key: string) => parseKey(key).getDay();

export function startOfWeek(key: string, weekStart: number): string {
  const wd = weekday(key);
  return addDays(key, -((wd - weekStart + 7) % 7));
}

export const monthKey = (key: string) => key.slice(0, 7);

export function monthGrid(year: number, month0: number, weekStart: number): string[] {
  const first = `${year}-${pad(month0 + 1)}-01`;
  const start = startOfWeek(first, weekStart);
  return Array.from({ length: 42 }, (_, i) => addDays(start, i));
}

export const timeToMin = (t?: string) => {
  if (!t) return NaN;
  const [h, m] = t.split(':').map(Number);
  return h * 60 + (m || 0);
};

/** Minutes between two times; wraps past midnight (23:30 → 07:00 = 450). */
export function spanMinutes(start: string, end: string): number {
  const s = timeToMin(start);
  const e = timeToMin(end);
  if (isNaN(s) || isNaN(e)) return NaN;
  return e >= s ? e - s : e + 1440 - s;
}

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function weekdayOrder(weekStart: number) {
  return Array.from({ length: 7 }, (_, i) => (weekStart + i) % 7);
}
