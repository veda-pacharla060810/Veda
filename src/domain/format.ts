import { prefs } from '../data/prefs';
import { MONTHS, WEEKDAYS, parseKey, pad, diffDays, todayKey } from './dates';

export function fmtDate(key?: string, opts: { long?: boolean; weekday?: boolean } = {}): string {
  if (!key) return '';
  const d = parseKey(key);
  if (opts.long) {
    const wd = opts.weekday ? WEEKDAYS[d.getDay()] + ', ' : '';
    const f = prefs.value.dateFormat;
    if (f === 'MDY') return `${wd}${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
    if (f === 'YMD') return `${wd}${d.getFullYear()} ${MONTHS[d.getMonth()]} ${d.getDate()}`;
    return `${wd}${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
  }
  const dd = pad(d.getDate()), mm = pad(d.getMonth() + 1), y = d.getFullYear();
  switch (prefs.value.dateFormat) {
    case 'MDY': return `${mm}/${dd}/${y}`;
    case 'YMD': return `${y}-${mm}-${dd}`;
    default: return `${dd}/${mm}/${y}`;
  }
}

export function fmtShort(key?: string) {
  if (!key) return '';
  const d = parseKey(key);
  const mon = MONTHS[d.getMonth()].slice(0, 3);
  return prefs.value.dateFormat === 'MDY' ? `${mon} ${d.getDate()}` : `${d.getDate()} ${mon}`;
}

export function fmtTime(t?: string): string {
  if (!t) return '';
  const [h, m] = t.split(':').map(Number);
  if (prefs.value.timeFormat === '24') return `${pad(h)}:${pad(m)}`;
  const ap = h >= 12 ? 'PM' : 'AM';
  return `${((h + 11) % 12) + 1}:${pad(m)} ${ap}`;
}

export function fmtNowTime(d = new Date()) {
  return fmtTime(`${pad(d.getHours())}:${pad(d.getMinutes())}`);
}

/** "today", "tomorrow", "in 6 days", "3 days ago" */
export function relDay(key: string): string {
  const n = diffDays(todayKey(), key);
  if (n === 0) return 'today';
  if (n === 1) return 'tomorrow';
  if (n === -1) return 'yesterday';
  return n > 0 ? `in ${n} days` : `${-n} days ago`;
}

/** Countdown text for a date (+ optional time). Hours only in the final 24 hours. */
export function countdown(date: string, time?: string, now = new Date()): string {
  const target = parseKey(date);
  if (time) {
    const [h, m] = time.split(':').map(Number);
    target.setHours(h, m || 0, 0, 0);
  } else target.setHours(23, 59, 59, 0);
  const ms = target.getTime() - now.getTime();
  if (ms < 0) return 'passed';
  const hours = Math.floor(ms / 3600000);
  if (hours < 24) return hours < 1 ? 'within the hour' : `${hours} h left`;
  const days = diffDays(todayKey(), date);
  return `${days} day${days === 1 ? '' : 's'} left`;
}

export function fmtBytes(n: number): string {
  if (!n) return '0 B';
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(u.length - 1, Math.floor(Math.log(n) / Math.log(1024)));
  return `${(n / Math.pow(1024, i)).toFixed(i ? 1 : 0)} ${u[i]}`;
}

export function fmtDuration(min: number) {
  if (isNaN(min)) return '—';
  const h = Math.floor(min / 60), m = Math.round(min % 60);
  return `${h} h ${pad(m)} m`;
}

export function greeting(d = new Date()) {
  const h = d.getHours();
  if (h < 5) return 'Good evening';
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}
