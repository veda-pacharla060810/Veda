import { kvGet, kvSet } from '../../data/db';

export type WidgetSize = 'S' | 'M' | 'L' | 'XL';
export interface WidgetMeta { id: string; title: string; mod: string | null; size: WidgetSize; description: string }
export interface LayoutItem { id: string; size: WidgetSize; hidden?: boolean }

export const WIDGETS: WidgetMeta[] = [
  { id: 'welcome', title: 'Welcome', mod: null, size: 'XL', description: 'Greeting, date, time and your own message' },
  { id: 'photos', title: 'Photo carousel', mod: null, size: 'M', description: 'Your own photos, slowly crossfading' },
  { id: 'quick', title: 'Quick actions', mod: null, size: 'XL', description: 'Create anything in one click' },
  { id: 'priorities', title: 'Priorities', mod: 'tasks', size: 'M', description: 'Your most important open tasks' },
  { id: 'today', title: "Today's schedule", mod: 'planner', size: 'M', description: 'The blocks you planned for today' },
  { id: 'calendar', title: 'Calendar', mod: 'calendar', size: 'M', description: 'A small month you can navigate' },
  { id: 'deadlines', title: 'Upcoming deadlines', mod: null, size: 'L', description: 'Due dates from the modules you choose' },
  { id: 'progress', title: 'Progress', mod: null, size: 'L', description: 'Goals, habits, projects and academics — only real data' },
  { id: 'habitsToday', title: 'Habits today', mod: 'habits', size: 'M', description: 'Tick off today’s habits' },
  { id: 'notes', title: 'Recent notes', mod: 'vault', size: 'L', description: 'Recently edited Knowledge Vault notes' },
  { id: 'materials', title: 'Recent materials', mod: 'academic', size: 'L', description: 'Recently uploaded study materials' },
  { id: 'exams', title: 'Exam countdowns', mod: 'academic', size: 'M', description: 'Days left until upcoming exams' },
  { id: 'budget', title: 'This month’s spending', mod: 'finance', size: 'M', description: 'Spending against your budget' },
];

export const DEFAULT_LAYOUT: LayoutItem[] = WIDGETS.map((w) => ({ id: w.id, size: w.size }));

export async function loadLayout(): Promise<LayoutItem[]> {
  const saved = await kvGet<LayoutItem[] | null>('dashboardLayout', null);
  if (!saved) return DEFAULT_LAYOUT;
  // add any widgets introduced after the layout was saved (hidden by default)
  const ids = new Set(saved.map((s) => s.id));
  return [...saved.filter((s) => WIDGETS.some((w) => w.id === s.id)), ...WIDGETS.filter((w) => !ids.has(w.id)).map((w) => ({ id: w.id, size: w.size, hidden: true }))];
}
export const saveLayout = (l: LayoutItem[]) => kvSet('dashboardLayout', l);
