import { table, type Row } from '../data/db';
import { occurrences } from '../domain/recurrence';
import { addDays, todayKey } from '../domain/dates';
import { isEnabled, moduleName } from './registry';

/**
 * Cross-module read models. They read records where they live (nothing is
 * copied) and only include modules that are switched on.
 */
export interface AgendaItem {
  key: string;            // unique per occurrence
  source: string;         // events | tasks | assignments | exams | projects | org
  sourceLabel: string;
  id: string;             // record id
  title: string;
  date: string;
  time?: string;
  endTime?: string;
  allDay?: boolean;
  color?: string;
  done?: boolean;
  route: string;          // where to open it
  priority?: string;
  record?: Row;
}

export async function calendarItems(from: string, to: string, opts: { includeEvents?: boolean } = {}): Promise<AgendaItem[]> {
  const out: AgendaItem[] = [];
  const cats = new Map((await table('categories').toArray()).map((c) => [c.id, c]));
  if (isEnabled('calendar') && opts.includeEvents !== false) {
    const evs = await table('events').toArray();
    for (const e of evs) {
      for (const d of occurrences(e as any, from, to)) {
        out.push({
          key: `ev:${e.id}:${d}`, source: 'events', sourceLabel: moduleName('calendar'), id: e.id, title: e.title || 'Untitled event', date: d,
          time: e.allDay ? undefined : e.start, endTime: e.allDay ? undefined : e.end, allDay: !!e.allDay,
          color: e.color || cats.get(e.categoryId)?.color, route: `calendar?event=${e.id}&date=${d}`, record: e,
        });
      }
    }
  }
  if (isEnabled('tasks')) {
    const ts = await table('tasks').where('due').between(from, to, true, true).toArray();
    for (const t of ts) out.push({ key: `task:${t.id}`, source: 'tasks', sourceLabel: moduleName('tasks'), id: t.id, title: t.title, date: t.due, time: t.dueTime, done: t.status === 'done', color: cats.get(t.categoryId)?.color, route: `tasks?open=${t.id}`, priority: t.priority, record: t });
    const ps = await table('projects').toArray();
    for (const p of ps) {
      if (p.orgId && !isEnabled('org')) continue;
      if (p.deadline && p.deadline >= from && p.deadline <= to) out.push({ key: `proj:${p.id}`, source: 'projects', sourceLabel: 'Project', id: p.id, title: `${p.title} (deadline)`, date: p.deadline, color: p.color, done: p.status === 'done', route: p.orgId ? `org/projects?open=${p.id}` : `tasks/projects?open=${p.id}`, record: p });
      for (const m of p.milestones || []) if (m.date && m.date >= from && m.date <= to) out.push({ key: `ms:${p.id}:${m.id}`, source: 'projects', sourceLabel: 'Milestone', id: p.id, title: `${m.title} · ${p.title}`, date: m.date, done: !!m.done, color: p.color, route: p.orgId ? `org/projects?open=${p.id}` : `tasks/projects?open=${p.id}`, record: p });
    }
  }
  if (isEnabled('academic')) {
    const classes = new Map((await table('classes').toArray()).map((c) => [c.id, c]));
    const as = await table('assignments').where('due').between(from, to, true, true).toArray();
    for (const a of as) out.push({ key: `asg:${a.id}`, source: 'assignments', sourceLabel: 'Assignment', id: a.id, title: a.title, date: a.due, time: a.dueTime, done: !!a.done, color: classes.get(a.classId)?.color, route: `academic/assignments?open=${a.id}`, priority: a.priority, record: a });
    const ex = await table('exams').where('date').between(from, to, true, true).toArray();
    for (const e of ex) out.push({ key: `exam:${e.id}`, source: 'exams', sourceLabel: 'Exam', id: e.id, title: e.title, date: e.date, time: e.time, done: e.status === 'done', color: classes.get(e.classId)?.color, route: `academic/exams?open=${e.id}`, record: e });
  }
  if (isEnabled('org')) {
    const ms = await table('meetings').where('date').between(from, to, true, true).toArray();
    for (const m of ms) out.push({ key: `meet:${m.id}`, source: 'org', sourceLabel: 'Meeting', id: m.id, title: m.title, date: m.date, time: m.time, route: `org/meetings?open=${m.id}`, record: m });
    const fu = [...(await table('outreach').toArray()), ...(await table('partners').toArray())].filter((r) => r.followUp && r.followUp >= from && r.followUp <= to);
    for (const r of fu) out.push({ key: `fu:${r.id}`, source: 'org', sourceLabel: 'Follow-up', id: r.id, title: `Follow up: ${r.organization || r.name}`, date: r.followUp, route: r.organization ? `org/outreach?open=${r.id}` : `org/partners?open=${r.id}`, record: r });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || (a.time || '').localeCompare(b.time || ''));
}

/** Upcoming deadlines for the dashboard (only categories the user selected). */
export async function deadlines(sources: string[], horizonDays: number): Promise<AgendaItem[]> {
  const today = todayKey();
  const items = await calendarItems(addDays(today, -60), addDays(today, horizonDays));
  return items.filter((i) => {
    if (i.done) return false;
    if (!sources.includes(i.source)) return false;
    if (i.source === 'events') return i.date >= today; // events are not "overdue"
    return true;
  });
}

/* ───────── Global search (⌘K) ───────── */
export interface SearchHit { title: string; sub: string; route: string; icon: string }

const SEARCHABLE: { mod: string; table: any; icon: string; fields: string[]; route: (r: Row) => string; label: (r: Row) => string; sub?: string }[] = [
  { mod: 'tasks', table: 'tasks', icon: 'tasks', fields: ['title', 'notes', 'tags'], route: (r) => `tasks?open=${r.id}`, label: (r) => r.title },
  { mod: 'tasks', table: 'projects', icon: 'flag', fields: ['title', 'description'], route: (r) => (r.orgId ? `org/projects?open=${r.id}` : `tasks/projects?open=${r.id}`), label: (r) => r.title, sub: 'Project' },
  { mod: 'calendar', table: 'events', icon: 'calendar', fields: ['title', 'notes', 'location'], route: (r) => `calendar?event=${r.id}&date=${r.date}`, label: (r) => r.title },
  { mod: 'planner', table: 'schedule', icon: 'planner', fields: ['title', 'notes'], route: (r) => `planner?date=${r.date || todayKey()}`, label: (r) => r.title },
  { mod: 'goals', table: 'goals', icon: 'goals', fields: ['title', 'description', 'notes'], route: (r) => `goals?open=${r.id}`, label: (r) => r.title },
  { mod: 'habits', table: 'habits', icon: 'habits', fields: ['name', 'notes'], route: () => `habits`, label: (r) => r.name },
  { mod: 'journal', table: 'journal', icon: 'journal', fields: ['title', 'body', 'tags'], route: (r) => `journal?open=${r.id}`, label: (r) => r.title || `Entry · ${r.date}` },
  { mod: 'vault', table: 'notes', icon: 'vault', fields: ['title', 'body', 'tags'], route: (r) => `vault?open=${r.id}`, label: (r) => r.title || 'Untitled note' },
  { mod: 'finance', table: 'expenses', icon: 'finance', fields: ['description', 'notes'], route: (r) => `finance?open=${r.id}`, label: (r) => r.description || 'Expense' },
  { mod: 'academic', table: 'classes', icon: 'academic', fields: ['name', 'teacher', 'room'], route: (r) => `academic/classes?open=${r.id}`, label: (r) => r.name, sub: 'Class' },
  { mod: 'academic', table: 'assignments', icon: 'academic', fields: ['title', 'description', 'notes'], route: (r) => `academic/assignments?open=${r.id}`, label: (r) => r.title, sub: 'Assignment' },
  { mod: 'academic', table: 'exams', icon: 'academic', fields: ['title', 'notes'], route: (r) => `academic/exams?open=${r.id}`, label: (r) => r.title, sub: 'Exam' },
  { mod: 'academic', table: 'materials', icon: 'file', fields: ['name', 'description', 'tags'], route: (r) => `academic/materials?open=${r.id}`, label: (r) => r.name, sub: 'Study material' },
  { mod: 'org', table: 'members', icon: 'users', fields: ['name', 'role', 'notes'], route: (r) => `org/team?open=${r.id}`, label: (r) => r.name, sub: 'Member' },
  { mod: 'org', table: 'partners', icon: 'org', fields: ['name', 'contact', 'notes'], route: (r) => `org/partners?open=${r.id}`, label: (r) => r.name, sub: 'Partner' },
  { mod: 'org', table: 'meetings', icon: 'org', fields: ['title', 'agenda', 'notes'], route: (r) => `org/meetings?open=${r.id}`, label: (r) => r.title, sub: 'Meeting' },
  { mod: 'vision', table: 'visionBoards', icon: 'vision', fields: ['title'], route: (r) => `vision?board=${r.id}`, label: (r) => r.title, sub: 'Vision board' },
];

export async function globalSearch(q: string, limit = 40): Promise<SearchHit[]> {
  const needle = q.trim().toLowerCase();
  if (needle.length < 2) return [];
  const hits: SearchHit[] = [];
  for (const s of SEARCHABLE) {
    if (!isEnabled(s.mod)) continue;
    const rows = await table(s.table).filter((r) => s.fields.some((f) => {
      const v = r[f];
      return Array.isArray(v) ? v.some((x) => String(x).toLowerCase().includes(needle)) : typeof v === 'string' && v.toLowerCase().includes(needle);
    })).limit(8).toArray();
    for (const r of rows) hits.push({ title: s.label(r) || 'Untitled', sub: s.sub || moduleName(s.mod), route: s.route(r), icon: s.icon });
    if (hits.length >= limit) break;
  }
  return hits;
}
