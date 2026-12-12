import { table, uid, type TableName, type Row } from './db';

/**
 * Generic links between records (e.g. exam → material, task → goal).
 * A link stores only the two ids; nothing is ever copied.
 */
export async function link(fromType: TableName, fromId: string, toType: TableName, toId: string) {
  const existing = await table('links').where('[fromType+fromId]').equals([fromType, fromId]).filter((l) => l.toType === toType && l.toId === toId).first();
  if (existing) return existing;
  const now = new Date().toISOString();
  const rec = { id: uid(), fromType, fromId, toType, toId, createdAt: now, updatedAt: now } as Row;
  await table('links').add(rec);
  return rec;
}

export async function unlink(fromType: TableName, fromId: string, toType: TableName, toId: string) {
  await table('links').where('[fromType+fromId]').equals([fromType, fromId]).filter((l) => l.toType === toType && l.toId === toId).delete();
}

export async function linkedTo(fromType: TableName, fromId: string, toType?: TableName): Promise<Row[]> {
  const ls = await table('links').where('[fromType+fromId]').equals([fromType, fromId]).toArray();
  return toType ? ls.filter((l) => l.toType === toType) : ls;
}

export async function linkedFrom(toType: TableName, toId: string): Promise<Row[]> {
  return table('links').where('[toType+toId]').equals([toType, toId]).toArray();
}

export const TYPE_LABEL: Partial<Record<TableName, string>> = {
  tasks: 'Task', events: 'Event', goals: 'Goal', exams: 'Exam', assignments: 'Assignment', classes: 'Class',
  projects: 'Project', materials: 'Material', notes: 'Note', meetings: 'Meeting', orgs: 'Organization',
};
