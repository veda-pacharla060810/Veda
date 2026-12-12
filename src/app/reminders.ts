import { table } from '../data/db';
import { occurrences } from '../domain/recurrence';
import { addDays, todayKey, parseKey } from '../domain/dates';
import { toast } from '../components/ui';
import { isEnabled } from './registry';
import { fmtTime } from '../domain/format';

/**
 * Event reminders. With no server, reminders can only fire while VEDA is open
 * (in a tab or as an installed app). Each reminder fires once.
 */
const FIRED_KEY = 'veda.firedReminders';

function fired(): Record<string, number> {
  try { return JSON.parse(localStorage.getItem(FIRED_KEY) || '{}'); } catch { return {}; }
}

async function check() {
  if (!isEnabled('calendar')) return;
  const now = Date.now();
  const today = todayKey();
  const evs = await table('events').filter((e) => e.reminder != null && e.reminder !== '').toArray();
  const f = fired();
  let changed = false;
  for (const e of evs) {
    for (const d of occurrences(e as any, addDays(today, -1), addDays(today, 8))) {
      const start = parseKey(d);
      if (!e.allDay && e.start) { const [h, m] = e.start.split(':').map(Number); start.setHours(h, m || 0, 0, 0); } else start.setHours(9, 0, 0, 0);
      const at = start.getTime() - Number(e.reminder) * 60000;
      const key = `${e.id}:${d}`;
      if (now >= at && now < start.getTime() + 3600000 && !f[key]) {
        f[key] = now; changed = true;
        const body = e.allDay ? `${e.title} — today` : `${e.title} at ${fmtTime(e.start)}`;
        toast(`Reminder: ${body}`, { ms: 12000 });
        try { if ('Notification' in window && Notification.permission === 'granted') new Notification('VEDA reminder', { body, tag: key }); } catch {}
      }
    }
  }
  if (changed) {
    const cutoff = now - 30 * 86400000;
    for (const k of Object.keys(f)) if (f[k] < cutoff) delete f[k];
    localStorage.setItem(FIRED_KEY, JSON.stringify(f));
  }
}

export function startReminders() {
  check().catch(() => {});
  const id = setInterval(() => check().catch(() => {}), 30000);
  return () => clearInterval(id);
}

export async function askNotificationPermission() {
  try {
    if ('Notification' in window && Notification.permission === 'default') await Notification.requestPermission();
  } catch {}
}
