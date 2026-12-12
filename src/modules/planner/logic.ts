import { table, type Row } from '../../data/db';
import { occurrences } from '../../domain/recurrence';
import { timeToMin } from '../../domain/dates';

/**
 * Schedule entries are only ever created by the user. An entry is either
 * one-off (date) or repeating (date = first day + repeat rule).
 */
export async function entriesForDate(date: string): Promise<Row[]> {
  const all = await table('schedule').toArray();
  return sortEntries(all.filter((e) => occurrences(e as any, date, date).length));
}

export function sortEntries(list: Row[]) {
  return [...list].sort((a, b) => {
    const ta = timeToMin(a.start), tb = timeToMin(b.start);
    if (!isNaN(ta) && !isNaN(tb) && ta !== tb) return ta - tb;
    if (isNaN(ta) !== isNaN(tb)) return isNaN(ta) ? 1 : -1;
    return (a.order ?? 0) - (b.order ?? 0);
  });
}
