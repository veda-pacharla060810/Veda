import { useEffect, useState } from 'preact/hooks';
import { table, type Row } from '../../data/db';
import { useLive } from '../../lib/hooks';
import { useRoute, setQuery } from '../../lib/router';
import { prefs } from '../../data/prefs';
import { Button, Card, Empty, PageHead } from '../../components/ui';
import { RecordDrawer, type Field } from '../../components/Form';
import { LineChart, BarChart } from '../../components/Charts';
import { addDays, todayKey, startOfWeek, spanMinutes, timeToMin, MONTHS, pad, parseKey } from '../../domain/dates';
import { fmtDate, fmtDuration, fmtTime, fmtShort } from '../../domain/format';
import { moduleName } from '../../app/registry';

const fields: Field[] = [
  { key: 'date', label: 'Night of', type: 'date', required: true, hint: 'The date you went to sleep.' },
  { key: 'sleepTime', label: 'Went to sleep', type: 'time', required: true },
  { key: 'wakeTime', label: 'Woke up', type: 'time', required: true },
  { key: 'notes', label: 'Notes (optional)', type: 'textarea' },
];

const avgClock = (times: string[]) => {
  // average clock times around midnight (e.g. 23:30 and 00:30 → 00:00)
  if (!times.length) return '';
  const mins = times.map((t) => { const m = timeToMin(t); return m < 720 ? m + 1440 : m; });
  const a = Math.round(mins.reduce((s, m) => s + m, 0) / mins.length) % 1440;
  return `${pad(Math.floor(a / 60))}:${pad(a % 60)}`;
};

export default function Sleep() {
  const r = useRoute();
  const ws = prefs.value.weekStart;
  const [editing, setEditing] = useState<Partial<Row> | null>(null);
  const [weekOf, setWeekOf] = useState(startOfWeek(todayKey(), ws));
  const recs = useLive(() => table('sleep').orderBy('date').reverse().toArray(), []) || [];
  useEffect(() => { if (r.query.new) { setEditing({ date: addDays(todayKey(), -1) }); setQuery({ new: undefined }); } }, [r.query.new]);

  const dur = (x: Row) => spanMinutes(x.sleepTime, x.wakeTime);
  const week = recs.filter((x) => x.date >= weekOf && x.date <= addDays(weekOf, 6));
  const avg = (list: Row[]) => (list.length ? list.reduce((s, x) => s + dur(x), 0) / list.length : NaN);
  const last30 = Array.from({ length: 30 }, (_, i) => addDays(todayKey(), i - 29)).map((d) => { const x = recs.find((r) => r.date === d); return { label: fmtShort(d), value: x ? Math.round((dur(x) / 60) * 10) / 10 : null }; });
  const months = Array.from({ length: 6 }, (_, i) => { const d = parseKey(todayKey()); d.setDate(1); d.setMonth(d.getMonth() - 5 + i); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; });
  const monthly = months.map((m) => { const l = recs.filter((x) => x.date.startsWith(m)); return { label: MONTHS[Number(m.slice(5)) - 1].slice(0, 3), value: l.length ? Math.round((avg(l) / 60) * 10) / 10 : 0, n: l.length }; });

  return (
    <div>
      <PageHead title={moduleName('sleep')} sub="Only the times you record. VEDA doesn't interpret or diagnose sleep.">
        <Button variant="primary" icon="plus" onClick={() => setEditing({ date: addDays(todayKey(), -1) })}>Log sleep</Button>
      </PageHead>
      {!recs.length ? <Card><Empty icon="sleep" title="No sleep records yet" text="Log when you went to sleep and woke up. Summaries appear once you have records." action={<Button variant="primary" onClick={() => setEditing({ date: addDays(todayKey(), -1) })}>Log sleep</Button>} /></Card> : (
        <div class="stack">
          <Card variant="veil" title="Week summary" actions={<><Button size="sm" iconOnly icon="chevL" label="Previous week" onClick={() => setWeekOf(addDays(weekOf, -7))} /><span class="small muted">{fmtShort(weekOf)} – {fmtShort(addDays(weekOf, 6))}</span><Button size="sm" iconOnly icon="chevR" label="Next week" onClick={() => setWeekOf(addDays(weekOf, 7))} /></>}>
            {!week.length ? <p class="muted small">No records this week.</p> : (
              <div class="grid-3">
                <div class="stat"><span class="stat__value">{fmtDuration(avg(week))}</span><span class="stat__label">average sleep ({week.length} night{week.length === 1 ? '' : 's'})</span></div>
                <div class="stat"><span class="stat__value">{fmtTime(avgClock(week.map((x) => x.sleepTime)))}</span><span class="stat__label">average bedtime</span></div>
                <div class="stat"><span class="stat__value">{fmtTime(avgClock(week.map((x) => x.wakeTime)))}</span><span class="stat__label">average wake time</span></div>
              </div>
            )}
          </Card>
          <div class="grid-2">
            <Card title="Last 30 nights (hours)">{last30.some((p) => p.value != null) ? <LineChart points={last30} label="Hours slept, last 30 nights" format={(n) => n + ' h'} yMin={0} /> : <p class="small muted">No records in the last 30 nights.</p>}</Card>
            <Card title="Monthly average (hours)"><BarChart data={monthly.map((m) => ({ label: m.label, value: m.value }))} label="Average hours slept per month" format={(n) => n + ' h'} /><p class="xs muted" style={{ marginTop: 6 }}>Months with no records show no bar.</p></Card>
          </div>
          <Card variant="plain" title="Records">
            <div class="list">{recs.slice(0, 120).map((x) => (
              <div class="row row--click" onClick={() => setEditing(x)}>
                <span class="time-col">{fmtDate(x.date)}</span>
                <div class="row__main"><div class="row__title num">{fmtTime(x.sleepTime)} → {fmtTime(x.wakeTime)}</div>{x.notes && <div class="row__meta ellipsis">{x.notes}</div>}</div>
                <span class="num small">{fmtDuration(dur(x))}</span>
              </div>
            ))}</div>
          </Card>
        </div>
      )}
      {editing && <RecordDrawer tableName="sleep" title={editing.id ? 'Edit sleep record' : 'Log sleep'} fields={fields} initial={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
