import { useState } from 'preact/hooks';
import { monthGrid, todayKey, MONTHS, WEEKDAYS, weekdayOrder, parseKey } from '../domain/dates';
import { prefs } from '../data/prefs';
import { Button } from './ui';

export function MiniCalendar({ value, onPick, marks, initialMonth }: { value?: string; onPick: (d: string) => void; marks?: Record<string, string[]>; initialMonth?: string }) {
  const start = parseKey(initialMonth || value || todayKey());
  const [ym, setYm] = useState({ y: start.getFullYear(), m: start.getMonth() });
  const ws = prefs.value.weekStart;
  const days = monthGrid(ym.y, ym.m, ws);
  const today = todayKey();
  const shift = (n: number) => { const t = ym.y * 12 + ym.m + n; setYm({ y: Math.floor(t / 12), m: t % 12 }); };
  return (
    <div class="minical">
      <div class="spread" style={{ marginBottom: 6 }}>
        <Button size="sm" variant="quiet" iconOnly icon="chevL" label="Previous month" onClick={() => shift(-1)} />
        <button class="btn btn--quiet btn--sm serif" style={{ fontSize: 'var(--fs-md)' }} onClick={() => { const n = new Date(); setYm({ y: n.getFullYear(), m: n.getMonth() }); }} title="Jump to this month">{MONTHS[ym.m]} {ym.y}</button>
        <Button size="sm" variant="quiet" iconOnly icon="chevR" label="Next month" onClick={() => shift(1)} />
      </div>
      <div class="minical__grid" role="grid" aria-label={`${MONTHS[ym.m]} ${ym.y}`}>
        {weekdayOrder(ws).map((d) => <span class="minical__wd" aria-hidden="true">{WEEKDAYS[d].slice(0, 2)}</span>)}
        {days.map((d) => {
          const inMonth = parseKey(d).getMonth() === ym.m;
          const dots = marks?.[d] || [];
          return (
            <button role="gridcell" class={'minical__day' + (inMonth ? '' : ' out') + (d === today ? ' today' : '') + (d === value ? ' sel' : '')} onClick={() => onPick(d)} aria-label={d + (dots.length ? `, ${dots.length} item(s)` : '')} aria-selected={d === value}>
              {parseKey(d).getDate()}
              {!!dots.length && <span class="minical__dots">{dots.slice(0, 3).map((c) => <i style={{ background: c || 'var(--accent-strong)' }} />)}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
