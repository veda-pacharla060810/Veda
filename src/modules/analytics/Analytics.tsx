import { useState } from 'preact/hooks';
import { table, kvGet, kvSet, type Row } from '../../data/db';
import { useLive } from '../../lib/hooks';
import { useSignal } from '../../lib/signal';
import { moduleState, isEnabled, moduleName } from '../../app/registry';
import { prefs } from '../../data/prefs';
import { Button, Card, Empty, PageHead, Modal } from '../../components/ui';
import { BarChart, HBars } from '../../components/Charts';
import { MONTHS, pad, daysInMonth, spanMinutes, todayKey } from '../../domain/dates';
import { fmtMoney } from '../../domain/money';
import { fmtDuration } from '../../domain/format';
import { occurrences } from '../../domain/recurrence';

/**
 * Monthly analytics. Every number is counted from records the user entered.
 * A metric with no data says so instead of showing an empty percentage.
 */
interface Metric { id: string; mod: string; label: string }
const METRICS: Metric[] = [
  { id: 'tasks', mod: 'tasks', label: 'Tasks completed' },
  { id: 'goals', mod: 'goals', label: 'Goals progressed' },
  { id: 'habits', mod: 'habits', label: 'Habit check-ins' },
  { id: 'expenses', mod: 'finance', label: 'Spending' },
  { id: 'assignments', mod: 'academic', label: 'Assignments completed' },
  { id: 'milestones', mod: 'tasks', label: 'Project milestones' },
  { id: 'calendar', mod: 'calendar', label: 'Calendar events' },
  { id: 'sleep', mod: 'sleep', label: 'Sleep records' },
  { id: 'journal', mod: 'journal', label: 'Journal entries' },
];
const addMonth = (m: string, n: number) => { const [y, mo] = m.split('-').map(Number); const t = y * 12 + mo - 1 + n; return `${Math.floor(t / 12)}-${pad((t % 12) + 1)}`; };
const label = (m: string) => `${MONTHS[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`;
const short = (m: string) => MONTHS[Number(m.slice(5)) - 1].slice(0, 3);

async function monthData(month: string) {
  const [y, mo] = month.split('-').map(Number);
  const end = `${month}-${pad(daysInMonth(y, mo - 1))}`;
  const inM = (iso?: string) => !!iso && iso.slice(0, 7) === month;
  const tasks = await table('tasks').toArray();
  const goals = await table('goals').toArray();
  const checks = await table('habitChecks').toArray();
  const exp = await table('expenses').toArray();
  const asg = await table('assignments').toArray();
  const projects = await table('projects').toArray();
  const events = await table('events').toArray();
  const sleep = await table('sleep').toArray();
  const journal = await table('journal').toArray();
  const ms = projects.flatMap((p) => (p.milestones || []).filter((m: any) => m.date && inM(m.date)));
  return {
    tasks: { done: tasks.filter((t) => t.status === 'done' && inM(t.completedAt)).length, created: tasks.filter((t) => inM(t.createdAt)).length },
    goals: { progressed: goals.filter((g) => inM(g.updatedAt)).length, completed: goals.filter((g) => g.status === 'done' && inM(g.completedAt || (g.status === 'done' ? g.updatedAt : ''))).length },
    habits: checks.filter((c) => inM(c.date)).length,
    expenses: { total: exp.filter((e) => inM(e.date)).reduce((s, e) => s + e.amount, 0), count: exp.filter((e) => inM(e.date)).length, byCat: exp.filter((e) => inM(e.date)) },
    assignments: { done: asg.filter((a) => a.done && inM(a.due || a.updatedAt)).length, due: asg.filter((a) => inM(a.due)).length },
    milestones: { total: ms.length, done: ms.filter((m: any) => m.done).length },
    calendar: events.reduce((s, e) => s + occurrences(e as any, `${month}-01`, end).length, 0),
    sleep: { n: sleep.filter((s) => inM(s.date)).length, avg: (() => { const l = sleep.filter((s) => inM(s.date)); return l.length ? l.reduce((a, s) => a + spanMinutes(s.sleepTime, s.wakeTime), 0) / l.length : NaN; })() },
    journal: journal.filter((j) => inM(j.date)).length,
  };
}

export default function Analytics() {
  useSignal(moduleState);
  const [month, setMonth] = useState(todayKey().slice(0, 7));
  const [choosing, setChoosing] = useState(false);
  const chosen = useLive(() => kvGet<string[] | null>('analyticsMetrics', null), []);
  const available = METRICS.filter((m) => isEnabled(m.mod));
  const active = available.filter((m) => !chosen || chosen.includes(m.id));
  const cur = useLive(() => monthData(month), [month]);
  const prev = useLive(() => monthData(addMonth(month, -1)), [month]);
  const trendMonths = Array.from({ length: 6 }, (_, i) => addMonth(month, i - 5));
  const trend = useLive(() => Promise.all(trendMonths.map(monthData)), [month]);
  const cats = useLive(() => table('categories').where('scope').equals('finance').toArray(), []) || [];
  if (!available.length) return <div><PageHead title={moduleName('analytics')} /><Card><Empty icon="analytics" title="Nothing to analyse yet" text="Turn on modules like Tasks, Habits or Finance. Analytics only ever uses records you have entered." /></Card></div>;
  if (!cur || !prev || !trend) return null;

  const cmp = (a: number, b: number) => (!b && !a ? '' : !b ? 'new this month' : a === b ? 'same as last month' : `${a > b ? '▲' : '▼'} ${Math.abs(a - b)} vs ${short(addMonth(month, -1))}`);
  const blocks: Record<string, any> = {
    tasks: { value: cur.tasks.done, unit: 'completed', sub: cmp(cur.tasks.done, prev.tasks.done), trend: trend.map((t) => t.tasks.done), has: cur.tasks.done || cur.tasks.created, extra: cur.tasks.created ? `${cur.tasks.created} created this month` : '' },
    goals: { value: cur.goals.progressed, unit: 'goals updated', sub: cur.goals.completed ? `${cur.goals.completed} completed` : cmp(cur.goals.progressed, prev.goals.progressed), trend: trend.map((t) => t.goals.progressed), has: cur.goals.progressed },
    habits: { value: cur.habits, unit: 'check-ins', sub: cmp(cur.habits, prev.habits), trend: trend.map((t) => t.habits), has: cur.habits },
    expenses: { value: fmtMoney(cur.expenses.total), unit: `${cur.expenses.count} expense${cur.expenses.count === 1 ? '' : 's'}`, sub: prev.expenses.total ? `${cur.expenses.total >= prev.expenses.total ? '▲' : '▼'} ${fmtMoney(Math.abs(cur.expenses.total - prev.expenses.total))} vs ${short(addMonth(month, -1))}` : '', trend: trend.map((t) => t.expenses.total / 100), has: cur.expenses.count, money: true },
    assignments: { value: cur.assignments.done, unit: cur.assignments.due ? `of ${cur.assignments.due} due this month` : 'completed', sub: '', trend: trend.map((t) => t.assignments.done), has: cur.assignments.due || cur.assignments.done },
    milestones: { value: cur.milestones.done, unit: `of ${cur.milestones.total} reached`, sub: '', trend: trend.map((t) => t.milestones.done), has: cur.milestones.total },
    calendar: { value: cur.calendar, unit: 'events', sub: cmp(cur.calendar, prev.calendar), trend: trend.map((t) => t.calendar), has: cur.calendar },
    sleep: { value: cur.sleep.n ? fmtDuration(cur.sleep.avg) : 0, unit: `average over ${cur.sleep.n} night${cur.sleep.n === 1 ? '' : 's'}`, sub: '', trend: trend.map((t) => (t.sleep.n ? Math.round((t.sleep.avg / 60) * 10) / 10 : 0)), has: cur.sleep.n, hours: true },
    journal: { value: cur.journal, unit: 'entries', sub: cmp(cur.journal, prev.journal), trend: trend.map((t) => t.journal), has: cur.journal },
  };
  const byCat = (() => { const m = new Map<string, number>(); for (const e of cur.expenses.byCat) m.set(e.categoryId || '', (m.get(e.categoryId || '') || 0) + e.amount); return [...m].map(([id, v]) => ({ label: cats.find((c) => c.id === id)?.name || 'No category', value: v, color: cats.find((c) => c.id === id)?.color })).sort((a, b) => b.value - a.value); })();

  return (
    <div>
      <PageHead title={moduleName('analytics')} sub="Counted only from records you entered.">
        <Button icon="settings" onClick={() => setChoosing(true)}>Choose metrics</Button>
      </PageHead>
      <div class="toolbar">
        <Button size="sm" iconOnly icon="chevL" label="Previous month" onClick={() => setMonth(addMonth(month, -1))} />
        <h2 style={{ fontSize: 'var(--fs-xl)', minWidth: 170, textAlign: 'center' }}>{label(month)}</h2>
        <Button size="sm" iconOnly icon="chevR" label="Next month" onClick={() => setMonth(addMonth(month, 1))} />
        <Button size="sm" onClick={() => setMonth(todayKey().slice(0, 7))}>This month</Button>
      </div>
      {!active.length ? <Card><Empty small title="No metrics selected" action={<Button onClick={() => setChoosing(true)}>Choose metrics</Button>} /></Card> : (
        <div class="grid-auto" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))' }}>
          {active.map((m) => {
            const b = blocks[m.id];
            const anyTrend = b.trend.some((x: number) => x > 0);
            return (
              <Card variant={['veil', 'paper', 'plain'][active.indexOf(m) % 3] as any} title={m.label}>
                {!b.has ? <p class="small muted">No {m.label.toLowerCase()} recorded in {label(month)}.</p> : (
                  <>
                    <div class="stat"><span class="stat__value">{b.value}</span><span class="stat__label">{b.unit}</span></div>
                    {(b.sub || b.extra) && <div class="small muted" style={{ marginTop: 6 }}>{[b.sub, b.extra].filter(Boolean).join(' · ')}</div>}
                  </>
                )}
                {anyTrend && <div style={{ marginTop: 14 }}><BarChart height={110} label={`${m.label}, last 6 months`} data={trendMonths.map((mm, i) => ({ label: short(mm), value: b.trend[i], highlight: mm === month }))} format={(n) => (b.money ? fmtMoney(Math.round(n * 100)).replace(/\.00$/, '') : b.hours ? n + 'h' : String(n))} /></div>}
                {m.id === 'expenses' && !!byCat.length && <div style={{ marginTop: 16 }}><HBars data={byCat.slice(0, 5)} format={(n) => fmtMoney(n)} /></div>}
              </Card>
            );
          })}
        </div>
      )}
      {choosing && (
        <Modal title="Choose metrics" onClose={() => setChoosing(false)} actions={<Button variant="primary" onClick={() => setChoosing(false)}>Done</Button>}>
          <p class="small muted">Only metrics from modules that are turned on are listed.</p>
          <div class="stack-sm" style={{ marginTop: 10 }}>{available.map((m) => {
            const on = !chosen || chosen.includes(m.id);
            return <label class="check"><input type="checkbox" checked={on} onChange={() => { const cur2 = chosen || available.map((x) => x.id); kvSet('analyticsMetrics', on ? cur2.filter((x) => x !== m.id) : [...cur2, m.id]); }} />{m.label}</label>;
          })}</div>
        </Modal>
      )}
    </div>
  );
}
