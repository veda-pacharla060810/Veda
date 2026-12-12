import { table, uid, type Row } from '../../data/db';

export async function toggleCheck(habitId: string, date: string) {
  const t = table('habitChecks');
  const existing = await t.where('[habitId+date]').equals([habitId, date]).first();
  if (existing) await t.delete(existing.id);
  else {
    const now = new Date().toISOString();
    await t.add({ id: uid(), habitId, date, createdAt: now, updatedAt: now } as Row);
  }
}

export async function checksFor(habitId: string): Promise<Set<string>> {
  const rows = await table('habitChecks').where('habitId').equals(habitId).toArray();
  return new Set(rows.map((r) => r.date));
}
