import { lazy } from 'preact/compat';
import { kvGet, kvSet, type TableName } from '../data/db';
import { signal } from '../lib/signal';

export interface ModuleDef {
  id: string;
  name: string;
  icon: string;
  group: 'Home' | 'Plan' | 'Grow' | 'Record' | 'Manage' | 'Know' | 'Insights';
  defaultEnabled: boolean;
  alwaysOn?: boolean;
  renamable?: boolean;
  description: string;
  tables: TableName[];
  component: any;
}

export const MODULES: ModuleDef[] = [
  { id: 'dashboard', name: 'Dashboard', icon: 'home', group: 'Home', defaultEnabled: true, alwaysOn: true, description: 'Your command center: greeting, photos and the widgets you choose.', tables: ['photos'], component: lazy(() => import('../modules/dashboard/Dashboard')) },
  { id: 'calendar', name: 'Calendar', icon: 'calendar', group: 'Plan', defaultEnabled: false, renamable: true, description: 'Month, week, day and agenda views for any year, with repeating events.', tables: ['events'], component: lazy(() => import('../modules/calendar/Calendar')) },
  { id: 'planner', name: 'Planner', icon: 'planner', group: 'Plan', defaultEnabled: false, renamable: true, description: 'Daily and weekly schedules with times you enter yourself.', tables: ['schedule'], component: lazy(() => import('../modules/planner/Planner')) },
  { id: 'tasks', name: 'Tasks', icon: 'tasks', group: 'Plan', defaultEnabled: false, renamable: true, description: 'Tasks, subtasks, deadlines, projects and saved views.', tables: ['tasks', 'projects'], component: lazy(() => import('../modules/tasks/Tasks')) },
  { id: 'goals', name: 'Goals', icon: 'goals', group: 'Grow', defaultEnabled: false, renamable: true, description: 'Short-term to lifetime goals with milestones and flexible progress.', tables: ['goals'], component: lazy(() => import('../modules/goals/Goals')) },
  { id: 'habits', name: 'Habits', icon: 'habits', group: 'Grow', defaultEnabled: false, renamable: true, description: 'Habits you define, with history, streaks and monthly summaries.', tables: ['habits', 'habitChecks'], component: lazy(() => import('../modules/habits/Habits')) },
  { id: 'vision', name: 'Vision Board', icon: 'vision', group: 'Grow', defaultEnabled: false, renamable: true, description: 'Boards for any year, several years or a lifetime.', tables: ['visionBoards', 'visionCards'], component: lazy(() => import('../modules/vision/Vision')) },
  { id: 'journal', name: 'Journal', icon: 'journal', group: 'Record', defaultEnabled: false, renamable: true, description: 'Private dated entries with Markdown, photos and tags.', tables: ['journal'], component: lazy(() => import('../modules/journal/Journal')) },
  { id: 'sleep', name: 'Sleep Log', icon: 'sleep', group: 'Record', defaultEnabled: false, renamable: true, description: 'Sleep and wake times you record, with weekly and monthly summaries.', tables: ['sleep'], component: lazy(() => import('../modules/sleep/Sleep')) },
  { id: 'period', name: 'Period Tracker', icon: 'period', group: 'Record', defaultEnabled: false, renamable: true, description: 'Optional, private cycle records. Predictions are labelled estimates.', tables: ['period'], component: lazy(() => import('../modules/period/Period')) },
  { id: 'finance', name: 'Finance', icon: 'finance', group: 'Manage', defaultEnabled: false, renamable: true, description: 'Expenses, categories, budgets and spending analytics in your currency.', tables: ['expenses', 'budgets'], component: lazy(() => import('../modules/finance/Finance')) },
  { id: 'academic', name: 'Academic Center', icon: 'academic', group: 'Manage', defaultEnabled: false, renamable: true, description: 'Classes, timetable, assignments, exams, study materials, grades and terms.', tables: ['classes', 'years', 'terms', 'timetable', 'assignments', 'exams', 'courseGrades', 'gradeItems', 'materials', 'materialFolders'], component: lazy(() => import('../modules/academic/Academic')) },
  { id: 'org', name: 'Organization HQ', icon: 'org', group: 'Manage', defaultEnabled: false, renamable: true, description: 'Team, projects, partners, outreach, meetings and updates for any organization.', tables: ['orgs', 'members', 'partners', 'outreach', 'meetings', 'orgUpdates'], component: lazy(() => import('../modules/org/Org')) },
  { id: 'vault', name: 'Knowledge Vault', icon: 'vault', group: 'Know', defaultEnabled: false, renamable: true, description: 'Notes, research and references in folders you design.', tables: ['notes', 'noteFolders'], component: lazy(() => import('../modules/vault/Vault')) },
  { id: 'analytics', name: 'Monthly Analytics', icon: 'analytics', group: 'Insights', defaultEnabled: false, renamable: true, description: 'Monthly summaries built only from records you entered.', tables: [], component: lazy(() => import('../modules/analytics/Analytics')) },
];

export const SettingsPage = lazy(() => import('../modules/settings/Settings'));

export interface ModuleState { enabled: Record<string, boolean>; order: string[]; names: Record<string, string> }

const defaultState = (): ModuleState => ({
  enabled: Object.fromEntries(MODULES.map((m) => [m.id, m.defaultEnabled])),
  order: MODULES.map((m) => m.id),
  names: {},
});

export const moduleState = signal<ModuleState>(defaultState());

export async function loadModuleState() {
  const s = await kvGet<ModuleState | null>('modules', null);
  if (s) {
    const d = defaultState();
    moduleState.value = {
      enabled: { ...d.enabled, ...s.enabled, dashboard: true },
      order: [...s.order.filter((id) => MODULES.some((m) => m.id === id)), ...d.order.filter((id) => !s.order.includes(id))],
      names: s.names || {},
    };
  }
}

export async function setModuleState(patch: Partial<ModuleState>) {
  moduleState.value = { ...moduleState.value, ...patch };
  await kvSet('modules', moduleState.value);
}

export const isEnabled = (id: string) => id === 'dashboard' || id === 'settings' || !!moduleState.value.enabled[id];
export const moduleName = (id: string) => moduleState.value.names[id] || MODULES.find((m) => m.id === id)?.name || id;
export const enabledModules = () =>
  moduleState.value.order.map((id) => MODULES.find((m) => m.id === id)!).filter((m) => m && isEnabled(m.id));
