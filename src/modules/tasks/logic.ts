import { save, table, type Row } from '../../data/db';
import { nextOccurrence } from '../../domain/recurrence';
import { todayKey } from '../../domain/dates';

export const PRIORITIES = [
  { value: 'high', label: 'High' }, { value: 'medium', label: 'Medium' }, { value: 'low', label: 'Low' }, { value: 'none', label: 'None' },
];
export const PRI_RANK: Record<string, number> = { high: 0, medium: 1, low: 2, none: 3 };

export function sortTasks(a: Row, b: Row) {
  return (PRI_RANK[a.priority || 'none'] - PRI_RANK[b.priority || 'none']) || (a.due || '9999').localeCompare(b.due || '9999') || (a.order ?? 0) - (b.order ?? 0);
}

/**
 * Complete / reopen a task. Completing a repeating task records the finished
 * occurrence in history and rolls the task forward to its next due date.
 */
export async function setTaskDone(t: Row, done: boolean) {
  if (!done) return save('tasks', { id: t.id, status: 'open', completedAt: null });
  if (t.repeat && t.due) {
    const next = nextOccurrence({ date: t.due, repeat: t.repeat }, t.due);
    // history copy of the finished occurrence
    await save('tasks', { ...t, id: undefined, repeat: null, status: 'done', completedAt: new Date().toISOString(), seriesId: t.seriesId || t.id, subtasks: (t.subtasks || []).map((s: any) => ({ ...s, done: true })) });
    if (next) return save('tasks', { id: t.id, due: next, start: t.start ? next : t.start, subtasks: (t.subtasks || []).map((s: any) => ({ ...s, done: false })) });
    return save('tasks', { id: t.id, status: 'done', completedAt: new Date().toISOString() });
  }
  return save('tasks', { id: t.id, status: 'done', completedAt: new Date().toISOString() });
}

export function taskBucket(t: Row, today = todayKey()): 'overdue' | 'today' | 'upcoming' | 'someday' | 'done' {
  if (t.status === 'done') return 'done';
  if (!t.due) return 'someday';
  if (t.due < today) return 'overdue';
  if (t.due === today) return 'today';
  return 'upcoming';
}

export async function openTasks() {
  return table('tasks').where('status').equals('open').toArray();
}
