import type { Row } from '../../data/db';

/**
 * Goals can track progress in different ways — not everything is a percentage.
 *  percent    manual 0–100
 *  count      current / target with a unit (e.g. 12 / 20 books)
 *  milestones done / total milestones
 *  status     no number: Not started → In progress → Done
 */
export function goalProgress(g: Row): { percent: number | null; text: string } {
  switch (g.progressType) {
    case 'percent': {
      const p = Math.max(0, Math.min(100, Number(g.percent) || 0));
      return { percent: p, text: `${p}%` };
    }
    case 'count': {
      const t = Number(g.targetCount) || 0, c = Number(g.current) || 0;
      return { percent: t ? Math.min(100, (c / t) * 100) : null, text: `${c} / ${t || '?'}${g.unit ? ' ' + g.unit : ''}` };
    }
    case 'milestones': {
      const ms = g.milestones || [];
      const d = ms.filter((m: any) => m.done).length;
      return { percent: ms.length ? (d / ms.length) * 100 : null, text: ms.length ? `${d} of ${ms.length} milestones` : 'No milestones yet' };
    }
    default:
      return { percent: null, text: g.status === 'done' ? 'Done' : g.status === 'active' ? 'In progress' : 'Not started' };
  }
}
