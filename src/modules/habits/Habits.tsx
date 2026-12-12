import { useEffect, useState } from 'preact/hooks';
import { table, save, type Row } from '../../data/db';
import { useLive } from '../../lib/hooks';
import { useRoute, setQuery } from '../../lib/router';
import { prefs } from '../../data/prefs';
import { Button, Card, Empty, PageHead, Tabs, Menu, toast } from '../../components/ui';
import { RecordDrawer, type Field } from '../../components/Form';
import { CategoryManager, useCategories } from '../../components/Categories';
import { toggleCheck } from './logic';
import { isDue, currentStreak, longestStreak } from '../../domain/stats';
import { addDays, todayKey, startOfWeek, parseKey, WEEKDAYS, MONTHS, monthGrid, weekdayOrder, monthKey, daysInMonth, pad } from '../../domain/dates';
import { fmtShort } from '../../domain/format';
import { moduleName } from '../../app/registry';

function habitFields(cats: { value: string; label: string }[]): Field[] {
  return [
    { key: 'name', label: 'Habit', type: 'text', required: true, span: 2 },
    { key: 'freq', label: 'Frequency', type: 'select', required: true, options: [{ value: 'daily', label: 'Every day' }, { value: 'days', label: 'On specific days' }, { value: 'weekly', label: 'A number of times per week' }] },
    { key: 'categoryId', label: 'Category', type: 'select', options: cats },
    { key: 'days', label: 'Days', type: 'custom', show: (v) => v.freq === 'days', render: (v: number[] = [], set) => (
      <div class="hstack" style={{ gap: 4 }}>{[1, 2, 3, 4, 5, 6, 0].map((d) => <button type="button" class="chip chip--btn" aria-pressed={v.includes(d)} onClick={() => set(v.includes(d) ? v.filter((x) => x !== d) : [...v, d])}>{WEEKDAYS[d].slice(0, 3)}</button>)}</div>
    ), validate: (v, a) => (a.freq === 'days' && !(v || []).length ? 'Choose at least one day.' : null) },
    { key: 'timesPerWeek', label: 'Times per week', type: 'number', min: 1, max: 7, show: (v) => v.freq === 'weekly', required: true },
    { key: 'startDate', label: 'Start tracking from', type: 'date' },
    { key: 'color', label: 'Colour', type: 'color' },
    { key: 'notes', label: 'Notes', type: 'textarea' },
  ];
}

export default function Habits() {
  const r = useRoute();
  const ws = prefs.value.weekStart;
  const [tab, setTab] = useState<'week' | 'month' | 'archived'>('week');
  const [weekOf, setWeekOf] = useState(startOfWeek(todayKey(), ws));
  const [month, setMonth] = useState(monthKey(todayKey()));
  const [editing, setEditing] = useState<Partial<Row> | null>(null);
  const [detail, setDetail] = useState<Row | null>(null);
  const [cats, setCats] = useState(false);
  const categories = useCategories('habits');
  const habits = useLive(() => table('habits').toArray(), []) || [];
  const checks = useLive(() => table('habitChecks').toArray(), []) || [];
  useEffect(() => { if (r.query.new) { setEditing({}); setQuery({ new: undefined }); } }, [r.query.new]);

  const active = habits.filter((h) => (tab === 'archived' ? h.archived : !h.archived)).sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.name.localeCompare(b.name));
  const doneSet = (id: string) => new Set(checks.filter((c) => c.habitId === id).map((c) => c.date));
  const today = todayKey();
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekOf, i));

  return (
    <div>
      <PageHead title={moduleName('habits')} sub="Track the habits you choose, at your own pace.">
        <Button icon="settings" onClick={() => setCats(true)}>Categories</Button>
        <Button variant="primary" icon="plus" onClick={() => setEditing({})}>New habit</Button>
      </PageHead>
      <Tabs value={tab} onChange={(v) => setTab(v as any)} tabs={[{ id: 'week', label: 'This week' }, { id: 'month', label: 'Monthly summary' }, { id: 'archived', label: 'Archived' }]} />
      {!active.length ? <Card><Empty icon="habits" title={tab === 'archived' ? 'No archived habits' : 'No habits yet'} text={tab === 'archived' ? undefined : 'Add a habit you want to keep track of. There are no suggestions — it’s entirely up to you.'} action={tab !== 'archived' && <Button variant="primary" onClick={() => setEditing({})}>New habit</Button>} /></Card>
        : tab === 'month' ? <MonthSummary habits={active} checks={checks} month={month} setMonth={setMonth} categories={categories} />
        : (
          <Card variant="veil">
            {tab === 'week' && (
              <div class="spread" style={{ marginBottom: 12 }}>
                <div class="hstack" style={{ gap: 4 }}>
                  <Button size="sm" iconOnly icon="chevL" label="Previous week" onClick={() => setWeekOf(addDays(weekOf, -7))} />
                  <Button size="sm" onClick={() => setWeekOf(startOfWeek(today, ws))}>This week</Button>
                  <Button size="sm" iconOnly icon="chevR" label="Next week" onClick={() => setWeekOf(addDays(weekOf, 7))} />
                </div>
                <span class="small muted">{fmtShort(days[0])} – {fmtShort(days[6])}</span>
              </div>
            )}
            <div class="habit-grid" aria-label="Habit check-ins">
              <span class="xs muted">Habit</span>
              {days.map((d) => <span class={'xs ' + (d === today ? '' : 'muted')} style={{ textAlign: 'center', fontWeight: d === today ? 750 : 600 }}>{WEEKDAYS[parseKey(d).getDay()].slice(0, 2)}<br />{parseKey(d).getDate()}</span>)}
              <span class="xs muted hide-sm" style={{ textAlign: 'right' }}>Streak</span>
              {active.map((h) => {
                const set = doneSet(h.id);
                const streak = currentStreak(h as any, set, today, ws);
                const weekCount = days.filter((d) => set.has(d)).length;
                return (
                  <>
                    <div class="hstack" style={{ gap: 8, flexWrap: 'nowrap', minWidth: 0 }}>
                      <span class="dot" style={{ background: h.color || categories.find((c) => c.id === h.categoryId)?.color }} />
                      <button class="btn btn--quiet btn--sm" style={{ padding: '0 4px', minWidth: 0, justifyContent: 'flex-start' }} onClick={() => setDetail(h)}><span class="ellipsis">{h.name}</span></button>
                      {h.freq === 'weekly' && <span class="xs muted">{weekCount}/{h.timesPerWeek}</span>}
                    </div>
                    {days.map((d) => {
                      const due = isDue(h as any, d);
                      const future = d > today;
                      const done = set.has(d);
                      if (!due && !done) return <span class="habit-cell na" title="Not scheduled" aria-label={`${d}: not scheduled`} />;
                      return <button class={'habit-cell' + (future ? ' future' : '')} aria-pressed={done} disabled={future} aria-label={`${h.name}, ${d}: ${done ? 'done' : 'not done'}`} onClick={() => !future && toggleCheck(h.id, d)}>{done && '✓'}</button>;
                    })}
                    <span class="small num hide-sm" style={{ textAlign: 'right' }}>{streak ? `${streak} ${h.freq === 'weekly' ? 'wk' : 'd'}` : '—'}</span>
                  </>
                );
              })}
            </div>
          </Card>
        )}
      {detail && <HabitDetail habit={habits.find((h) => h.id === detail.id) || detail} checks={checks} onClose={() => setDetail(null)} onEdit={() => { setEditing(detail); setDetail(null); }} />}
      {editing && <RecordDrawer tableName="habits" title={editing.id ? 'Edit habit' : 'New habit'} fields={habitFields(categories.map((c) => ({ value: c.id, label: c.name })))} initial={{ freq: 'daily', days: [], timesPerWeek: 3, startDate: todayKey(), ...editing }} onClose={() => setEditing(null)}
        extraFoot={editing.id ? <Button size="sm" icon="archive" onClick={async () => { await save('habits', { id: editing.id, archived: !editing.archived }); toast(editing.archived ? 'Habit restored' : 'Habit archived — history kept'); setEditing(null); }}>{editing.archived ? 'Unarchive' : 'Archive'}</Button> : null} />}
      {cats && <CategoryManager scope="habits" title="Habit categories" onClose={() => setCats(false)} />}
    </div>
  );
}

function monthStats(h: Row, set: Set<string>, month: string) {
  const [y, m] = month.split('-').map(Number);
  const today = todayKey();
  let due = 0, done = 0;
  for (let d = 1; d <= daysInMonth(y, m - 1); d++) {
    const k = `${month}-${pad(d)}`;
    if (k > today) break;
    if (set.has(k)) done++;
    if (h.freq !== 'weekly' && isDue(h as any, k)) due++;
  }
  if (h.freq === 'weekly') due = Math.round(((h.timesPerWeek || 1) * Math.min(daysInMonth(y, m - 1), Math.max(0, month === today.slice(0, 7) ? Number(today.slice(8)) : daysInMonth(y, m - 1)))) / 7);
  return { due, done };
}

function MonthSummary({ habits, checks, month, setMonth, categories }: { habits: Row[]; checks: Row[]; month: string; setMonth: (m: string) => void; categories: Row[] }) {
  const [y, m] = month.split('-').map(Number);
  const shift = (n: number) => { const t = y * 12 + (m - 1) + n; setMonth(`${Math.floor(t / 12)}-${pad((t % 12) + 1)}`); };
  return (
    <Card title={`${MONTHS[m - 1]} ${y}`} actions={<><Button size="sm" iconOnly icon="chevL" label="Previous month" onClick={() => shift(-1)} /><Button size="sm" iconOnly icon="chevR" label="Next month" onClick={() => shift(1)} /></>}>
      <div class="list">
        {habits.map((h) => {
          const set = new Set(checks.filter((c) => c.habitId === h.id).map((c) => c.date));
          const s = monthStats(h, set, month);
          return (
            <div class="row">
              <span class="dot" style={{ background: h.color || categories.find((c) => c.id === h.categoryId)?.color }} />
              <div class="row__main">
                <div class="row__title">{h.name}</div>
                <div class="bar" style={{ marginTop: 6 }}><i style={{ width: s.due ? Math.min(100, (s.done / s.due) * 100) + '%' : '0%' }} /></div>
              </div>
              <span class="small num muted" style={{ minWidth: 110, textAlign: 'right' }}>{s.done ? `${s.done} check-in${s.done === 1 ? '' : 's'}` : 'No check-ins yet'}{s.due ? ` of ${s.due}` : ''}</span>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

function HabitDetail({ habit: h, checks, onClose, onEdit }: { habit: Row; checks: Row[]; onClose: () => void; onEdit: () => void }) {
  const ws = prefs.value.weekStart;
  const [month, setMonth] = useState(monthKey(todayKey()));
  const set = new Set(checks.filter((c) => c.habitId === h.id).map((c) => c.date));
  const [y, m] = month.split('-').map(Number);
  const grid = monthGrid(y, m - 1, ws);
  const s = monthStats(h, set, month);
  const shift = (n: number) => { const t = y * 12 + (m - 1) + n; setMonth(`${Math.floor(t / 12)}-${pad((t % 12) + 1)}`); };
  const today = todayKey();
  return (
    <div class="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div class="drawer" role="dialog" aria-modal="true" aria-label={h.name}>
        <div class="drawer__head"><h2 class="ellipsis">{h.name}</h2><div class="hstack"><Button size="sm" icon="edit" onClick={onEdit}>Edit</Button><Button variant="quiet" iconOnly icon="x" label="Close" onClick={onClose} /></div></div>
        <div class="drawer__body stack">
          <div class="grid-3">
            <div class="stat"><span class="stat__value">{currentStreak(h as any, set, today, ws)}</span><span class="stat__label">current streak</span></div>
            <div class="stat"><span class="stat__value">{longestStreak(h as any, [...set])}</span><span class="stat__label">longest streak</span></div>
            <div class="stat"><span class="stat__value">{set.size}</span><span class="stat__label">total check-ins</span></div>
          </div>
          <div>
            <div class="spread" style={{ marginBottom: 8 }}>
              <b class="serif">{MONTHS[m - 1]} {y}</b>
              <div class="hstack" style={{ gap: 2 }}><Button size="sm" variant="quiet" iconOnly icon="chevL" label="Previous month" onClick={() => shift(-1)} /><Button size="sm" variant="quiet" iconOnly icon="chevR" label="Next month" onClick={() => shift(1)} /></div>
            </div>
            <div class="heat" style={{ maxWidth: 360 }}>
              {weekdayOrder(ws).map((d) => <span class="xs muted" style={{ textAlign: 'center' }}>{WEEKDAYS[d][0]}</span>)}
              {grid.map((d) => {
                const inM = parseKey(d).getMonth() === m - 1;
                if (!inM) return <i class="off" />;
                return <button class={set.has(d) ? 'on' : ''} style={{ aspectRatio: '1', borderRadius: 4, border: '1px solid var(--line)', background: set.has(d) ? 'var(--accent-strong)' : d > today ? 'transparent' : 'var(--surface-sunk)', cursor: d > today ? 'default' : 'pointer', fontSize: 10, color: set.has(d) ? 'var(--on-accent)' : 'var(--ink-muted)' }}
                  disabled={d > today} aria-label={`${d}: ${set.has(d) ? 'done' : 'not done'}`} onClick={() => toggleCheck(h.id, d)}>{parseKey(d).getDate()}</button>;
              })}
            </div>
            <p class="small muted" style={{ marginTop: 10 }}>{s.done} check-in{s.done === 1 ? '' : 's'} this month{s.due ? ` out of ${s.due} scheduled so far` : ''}. Tap a day to add or remove a check-in.</p>
          </div>
          {h.notes && <div><h4>Notes</h4><p class="muted" style={{ whiteSpace: 'pre-wrap' }}>{h.notes}</p></div>}
        </div>
      </div>
    </div>
  );
}
