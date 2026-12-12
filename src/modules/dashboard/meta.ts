import { kvGet, kvSet } from '../../data/db';

export type WidgetSize = 'S' | 'M' | 'L' | 'XL';
export interface WidgetMeta { id: string; title: string; mod: string | null; size: WidgetSize; description: string }
export interface LayoutItem { id: string; size: WidgetSize; hidden?: boolean }

export const WIDGETS: WidgetMeta[] = [
  { id: 'welcome', title: 'Welcome', mod: null, size: 'XL', description: 'Greeting, date, time and your own message' },
  { id: 'photos', title: 'Photo carousel', mod: null, size: 'M', description: 'Your own photos, slowly crossfading' },
  { id: 'quick', title: 'Quick actions', mod: null, size: 'XL', description: 'Create anything in one click' },
  { id: 'priorities', title: 'Priorities', mod: 'tasks', size: 'S', description: 'Your most important open tasks' },
  { id: 'today', title: "Today's schedule", mod: 'planner', size: 'L', description: 'The blocks you planned for today' },
  { id: 'calendar', title: 'Calendar', mod: 'calendar', size: 'S', description: 'A small month you can navigate' },
  { id: 'deadlines', title: 'Upcoming deadlines', mod: null, size: 'XL', description: 'Due dates from the modules you choose' },
  { id: 'progress', title: 'Progress', mod: null, size: 'M', description: 'Goals, habits, projects and academics — only real data' },
  { id: 'habitsToday', title: 'Habits today', mod: 'habits', size: 'M', description: 'Tick off today’s habits' },
  { id: 'notes', title: 'Recent notes', mod: 'vault', size: 'XL', description: 'Recently edited Knowledge Vault notes' },
  { id: 'materials', title: 'Recent materials', mod: 'academic', size: 'L', description: 'Recently uploaded study materials' },
  { id: 'exams', title: 'Exam countdowns', mod: 'academic', size: 'S', description: 'Days left until upcoming exams' },
  { id: 'budget', title: 'This month’s spending', mod: 'finance', size: 'S', description: 'Spending against your budget' },
];

/** The editorial default: a hero spread, then an asymmetric arrangement. */
const DEFAULT_ORDER: [string, WidgetSize][] = [
  ['welcome', 'XL'], ['photos', 'M'], ['quick', 'XL'],
  ['today', 'L'], ['priorities', 'S'], ['calendar', 'S'],
  ['deadlines', 'XL'], ['progress', 'M'],
  ['habitsToday', 'M'], ['notes', 'XL'],
  ['materials', 'L'], ['exams', 'S'], ['budget', 'S'],
];
export const DEFAULT_LAYOUT: LayoutItem[] = DEFAULT_ORDER.map(([id, size]) => ({ id, size }));
const LAYOUT_VERSION = 2;

export async function loadLayout(): Promise<LayoutItem[]> {
  let saved = await kvGet<LayoutItem[] | null>('dashboardLayout', null);
  if (!saved) return DEFAULT_LAYOUT;
  // the 2026 redesign introduced a new composition: adopt it once, keeping which widgets were hidden
  if ((await kvGet<number>('dashboardLayoutV', 1)) < LAYOUT_VERSION) {
    const hidden = new Set(saved.filter((l) => l.hidden).map((l) => l.id));
    saved = DEFAULT_LAYOUT.map((l) => ({ ...l, hidden: hidden.has(l.id) || undefined }));
    await kvSet('dashboardLayout', saved);
    await kvSet('dashboardLayoutV', LAYOUT_VERSION);
  }
  // add any widgets introduced after the layout was saved (hidden by default)
  const ids = new Set(saved.map((s) => s.id));
  return [...saved.filter((s) => WIDGETS.some((w) => w.id === s.id)), ...WIDGETS.filter((w) => !ids.has(w.id)).map((w) => ({ id: w.id, size: w.size, hidden: true }))];
}
export const saveLayout = async (l: LayoutItem[]) => { await kvSet('dashboardLayout', l); await kvSet('dashboardLayoutV', LAYOUT_VERSION); };
