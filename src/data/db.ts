import Dexie, { type Table } from 'dexie';

/**
 * VEDA local database. Every personal record lives here, on this device only.
 * Bump the version and add a new `.stores()` block when the schema changes;
 * never edit an existing version block (that is what keeps old data loadable).
 */
export type Row = { id: string; createdAt: string; updatedAt: string; [k: string]: any };

export const TABLES = {
  // core
  kv: 'id',
  categories: 'id, scope, name',
  photos: 'id, order',
  // shared
  files: 'id, sha256, createdAt',
  links: 'id, [fromType+fromId], [toType+toId]',
  // planning
  events: 'id, date, categoryId, recurring',
  schedule: 'id, date, recurring',
  tasks: 'id, status, due, projectId, categoryId, createdAt',
  projects: 'id, orgId, status',
  // growth
  goals: 'id, horizon, archived',
  habits: 'id, archived',
  habitChecks: 'id, habitId, date, [habitId+date]',
  visionBoards: 'id, archived',
  visionCards: 'id, boardId, order',
  // records
  journal: 'id, date, pinned, archived',
  sleep: 'id, date',
  period: 'id, start',
  // finance
  expenses: 'id, date, categoryId',
  budgets: 'id, month',
  // knowledge
  notes: 'id, folderId, updatedAt, pinned, archived',
  noteFolders: 'id, parentId',
  // academic
  classes: 'id, archived, yearId',
  years: 'id',
  terms: 'id, yearId',
  timetable: 'id, dayKey',
  assignments: 'id, classId, due, done',
  exams: 'id, classId, date',
  courseGrades: 'id, classId, termId',
  gradeItems: 'id, classId',
  materials: 'id, classId, folderId, kind, createdAt, pinned, favorite, *tags',
  materialFolders: 'id, parentId, classId',
  // organization
  orgs: 'id',
  members: 'id, orgId',
  partners: 'id, orgId',
  outreach: 'id, orgId, followUp',
  meetings: 'id, orgId, date',
  orgUpdates: 'id, orgId, date',
} as const;

export type TableName = keyof typeof TABLES;
export const TABLE_NAMES = Object.keys(TABLES) as TableName[];

class VedaDB extends Dexie {
  constructor() {
    super('veda');
    this.version(1).stores(TABLES as any);
  }
}

export const db = new VedaDB();
export const table = (name: TableName) => (db as any).table(name) as Table<Row, string>;

export const uid = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
      });

const nowIso = () => new Date().toISOString();

/** Create or update a record. Returns the saved record. */
export async function save(name: TableName, data: Partial<Row>): Promise<Row> {
  const t = table(name);
  const now = nowIso();
  if (data.id) {
    const existing = await t.get(data.id);
    if (existing) {
      const merged = { ...existing, ...data, updatedAt: now } as Row;
      await t.put(merged);
      return merged;
    }
  }
  const rec = { ...data, id: data.id || uid(), createdAt: data.createdAt || now, updatedAt: now } as Row;
  await t.put(rec);
  return rec;
}

export async function remove(name: TableName, id: string) {
  await (db as any).transaction('rw', [table(name), table('links')], async () => {
    await table(name).delete(id);
    const links: any = table('links');
    await links.where('[fromType+fromId]').equals([name, id]).delete();
    await links.where('[toType+toId]').equals([name, id]).delete();
  });
}

export async function kvGet<T = any>(key: string, fallback: T): Promise<T> {
  const r = await table('kv').get(key);
  return r ? (r.value as T) : fallback;
}
export async function kvSet(key: string, value: any) {
  await table('kv').put({ id: key, value, createdAt: nowIso(), updatedAt: nowIso() } as Row);
}
