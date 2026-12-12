import { addDays, addMonths, diffDays, parseKey, weekday, daysInMonth, pad, startOfWeek } from './dates';

/**
 * Repeat rule (a subset of iCalendar RRULE). Occurrences are computed for the
 * range on screen and never stored, so the calendar works for any year.
 */
export interface Repeat {
  freq: 'daily' | 'weekly' | 'monthly' | 'yearly';
  interval?: number;          // every N units (default 1)
  byWeekday?: number[];       // weekly: 0=Sun..6=Sat
  monthlyMode?: 'date' | 'weekday'; // monthly: same date, or "2nd Tuesday"
  until?: string;             // inclusive end date
  count?: number;             // stop after N occurrences
}

export interface Recurring {
  date: string;               // first occurrence
  repeat?: Repeat | null;
  exdates?: string[];         // occurrences deleted or overridden
}

const MAX_ITER = 20000;

/** nth weekday of month info for a date: e.g. 2nd Tuesday, or -1 = last */
function nthWeekday(key: string) {
  const d = parseKey(key);
  const n = Math.ceil(d.getDate() / 7);
  const last = d.getDate() + 7 > daysInMonth(d.getFullYear(), d.getMonth());
  return { wd: d.getDay(), n, last };
}

function nthWeekdayOf(year: number, month0: number, wd: number, n: number, last: boolean): string | null {
  const dim = daysInMonth(year, month0);
  if (last && n >= 5) {
    for (let day = dim; day > dim - 7; day--) if (new Date(year, month0, day).getDay() === wd) return `${year}-${pad(month0 + 1)}-${pad(day)}`;
  }
  let count = 0;
  for (let day = 1; day <= dim; day++) {
    if (new Date(year, month0, day).getDay() === wd && ++count === n) return `${year}-${pad(month0 + 1)}-${pad(day)}`;
  }
  return null;
}

/** All occurrence dates of `item` within [from, to] (inclusive). */
export function occurrences(item: Recurring, from: string, to: string): string[] {
  const r = item.repeat;
  const ex = new Set(item.exdates || []);
  if (!r) return item.date >= from && item.date <= to && !ex.has(item.date) ? [item.date] : [];
  const interval = Math.max(1, r.interval || 1);
  const out: string[] = [];
  let produced = 0;
  const push = (k: string) => {
    if (r.until && k > r.until) return false;
    if (r.count && produced >= r.count) return false;
    produced++;
    if (k >= from && k <= to && !ex.has(k)) out.push(k);
    return true;
  };
  const start = item.date;

  if (r.freq === 'daily') {
    // jump close to `from` for speed when there is no count limit
    let i = 0;
    if (!r.count && from > start) i = Math.floor(diffDays(start, from) / interval);
    for (let it = 0; it < MAX_ITER; it++, i++) {
      const k = addDays(start, i * interval);
      if (k > to) break;
      if (!push(k)) break;
    }
  } else if (r.freq === 'weekly') {
    const days = (r.byWeekday && r.byWeekday.length ? [...r.byWeekday] : [weekday(start)]).sort();
    const week0 = startOfWeek(start, 0);
    let w = 0;
    if (!r.count && from > start) w = Math.max(0, Math.floor(diffDays(week0, from) / 7 / interval) - 1);
    outer: for (let it = 0; it < MAX_ITER; it++, w++) {
      const ws = addDays(week0, w * 7 * interval);
      if (ws > to) break;
      for (const d of days) {
        const k = addDays(ws, d);
        if (k < start) continue;
        if (k > to) break outer;
        if (!push(k)) break outer;
      }
    }
  } else if (r.freq === 'monthly') {
    const s = parseKey(start);
    const info = nthWeekday(start);
    for (let i = 0; i < MAX_ITER; i++) {
      const total = s.getFullYear() * 12 + s.getMonth() + i * interval;
      const y = Math.floor(total / 12), m = total - y * 12;
      let k: string | null;
      if (r.monthlyMode === 'weekday') k = nthWeekdayOf(y, m, info.wd, info.last && info.n >= 5 ? 5 : info.n, info.last && info.n >= 5);
      else k = s.getDate() <= daysInMonth(y, m) ? `${y}-${pad(m + 1)}-${pad(s.getDate())}` : null; // skip months without that date (e.g. 31st)
      if (k && k > to) break;
      if (k && !push(k)) break;
      if (`${y}-${pad(m + 1)}` > to.slice(0, 7)) break;
    }
  } else if (r.freq === 'yearly') {
    const s = parseKey(start);
    for (let i = 0; i < MAX_ITER; i++) {
      const y = s.getFullYear() + i * interval;
      const m = s.getMonth();
      // Feb 29 events only occur in leap years
      const k = s.getDate() <= daysInMonth(y, m) ? `${y}-${pad(m + 1)}-${pad(s.getDate())}` : null;
      if (k && k > to) break;
      if (k && !push(k)) break;
      if (y > Number(to.slice(0, 4))) break;
    }
  }
  return out;
}

/** Next occurrence strictly after `after` (used to roll recurring tasks forward). */
export function nextOccurrence(item: Recurring, after: string): string | null {
  const probe = occurrences({ ...item, exdates: [] }, addDays(after, 1), addMonths(after, 12 * 12));
  return probe[0] || null;
}

export function describeRepeat(r?: Repeat | null): string {
  if (!r) return 'Does not repeat';
  const n = r.interval && r.interval > 1 ? r.interval : 0;
  const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  let s = '';
  if (r.freq === 'daily') s = n ? `Every ${n} days` : 'Daily';
  if (r.freq === 'weekly') s = (n ? `Every ${n} weeks` : 'Weekly') + (r.byWeekday?.length ? ' on ' + r.byWeekday.map((d) => names[d]).join(', ') : '');
  if (r.freq === 'monthly') s = (n ? `Every ${n} months` : 'Monthly') + (r.monthlyMode === 'weekday' ? ' (same weekday)' : '');
  if (r.freq === 'yearly') s = n ? `Every ${n} years` : 'Yearly';
  if (r.until) s += ` until ${r.until}`;
  if (r.count) s += `, ${r.count} times`;
  return s;
}
