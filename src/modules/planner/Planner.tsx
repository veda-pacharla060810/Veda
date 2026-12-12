import { useEffect, useState } from 'preact/hooks';
import { table, save, remove, type Row } from '../../data/db';
import { useLive } from '../../lib/hooks';
import { useRoute, setQuery } from '../../lib/router';
import { prefs, setPrefs, uiGet, uiSet } from '../../data/prefs';
import { useSignal } from '../../lib/signal';
import { Button, Card, Empty, Modal, PageHead, Seg, Menu, toast, confirmDialog } from '../../components/ui';
import { RecordDrawer, type Field } from '../../components/Form';
import { entriesForDate, sortEntries } from './logic';
import { addDays, todayKey, startOfWeek, parseKey, WEEKDAYS, timeToMin, spanMinutes } from '../../domain/dates';
import { fmtDate, fmtTime, fmtShort, fmtDuration } from '../../domain/format';
import { describeRepeat, occurrences } from '../../domain/recurrence';
import { isEnabled, moduleName } from '../../app/registry';
import { slotsForDate } from '../academic/timetableLogic';

const fields: Field[] = [
  { key: 'title', label: 'Activity', type: 'text', required: true, span: 2, placeholder: 'What will you do?' },
  { key: 'date', label: 'Date', type: 'date', required: true },
  { key: 'color', label: 'Colour', type: 'color' },
  { key: 'start', label: 'Start time (optional)', type: 'time' },
  { key: 'end', label: 'End time (optional)', type: 'time', validate: (v, all) => (v && !all.start ? 'Add a start time first.' : null) },
  { key: 'repeat', label: 'Repeat (optional)', type: 'repeat', hint: 'Use this only for entries you want on several days.' },
  { key: 'notes', label: 'Notes', type: 'textarea' },
];

export default function Planner() {
  const r = useRoute();
  const p = useSignal(prefs);
  const [view, setView] = useState<'day' | 'week'>(uiGet('plannerView', 'day'));
  const [date, setDate] = useState(r.query.date || todayKey());
  const [editing, setEditing] = useState<Partial<Row> | null>(null);
  const [copying, setCopying] = useState(false);
  const [dayWindow, setDayWindow] = useState(false);
  const [overlay, setOverlay] = useState<boolean>(uiGet('plannerOverlay', true));
  useEffect(() => { if (r.query.date) setDate(r.query.date); if (r.query.new) { setEditing({ date: r.query.date || date }); setQuery({ new: undefined }); } }, [r.query.new, r.query.date]);
  useEffect(() => uiSet('plannerView', view), [view]);

  const step = (n: number) => setDate(addDays(date, view === 'week' ? 7 * n : n));
  const weekStart = startOfWeek(date, p.weekStart);
  return (
    <div>
      <PageHead title={moduleName('planner')} sub="Your own blocks, at the times you choose. Nothing is scheduled for you.">
        <Button icon="clock" onClick={() => setDayWindow(true)}>My day</Button>
        <Button variant="primary" icon="plus" onClick={() => setEditing({ date })}>New entry</Button>
      </PageHead>
      <div class="toolbar">
        <div class="hstack" style={{ gap: 4 }}>
          <Button size="sm" iconOnly icon="chevL" label="Previous" onClick={() => step(-1)} />
          <Button size="sm" onClick={() => setDate(todayKey())}>Today</Button>
          <Button size="sm" iconOnly icon="chevR" label="Next" onClick={() => step(1)} />
        </div>
        <input class="input" type="date" aria-label="Go to date" style={{ width: 170 }} value={date} onInput={(e) => { const v = (e.target as HTMLInputElement).value; if (v) setDate(v); }} />
        <h2 style={{ fontSize: 'var(--fs-xl)' }}>{view === 'day' ? fmtDate(date, { long: true, weekday: true }) : `Week of ${fmtShort(weekStart)}`}</h2>
        <span class="grow" />
        {isEnabled('academic') && <label class="check small"><input type="checkbox" checked={overlay} onChange={(e) => { const v = (e.target as HTMLInputElement).checked; setOverlay(v); uiSet('plannerOverlay', v); }} />Show timetable</label>}
        {view === 'day' && <Button size="sm" icon="copy" onClick={() => setCopying(true)}>Copy day</Button>}
        <Seg value={view} onChange={setView} label="Planner view" options={[{ id: 'day', label: 'Day' }, { id: 'week', label: 'Week' }]} />
      </div>
      {view === 'day' ? <DayPlan date={date} overlay={overlay && isEnabled('academic')} onEdit={setEditing} />
        : <div class="cal-week">{Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)).map((d) => <WeekDay date={d} overlay={overlay && isEnabled('academic')} onEdit={setEditing} onOpen={() => { setDate(d); setView('day'); }} />)}</div>}
      {editing && <RecordDrawer tableName="schedule" title={editing.id ? 'Edit entry' : 'New schedule entry'} fields={fields} initial={{ color: '', ...editing }} onClose={() => setEditing(null)}
        transform={(v) => ({ ...v, recurring: v.repeat ? 1 : 0 })} />}
      {copying && <CopyDay from={date} onClose={() => setCopying(false)} />}
      {dayWindow && <DayWindow onClose={() => setDayWindow(false)} />}
    </div>
  );
}

function DayPlan({ date, overlay, onEdit }: { date: string; overlay: boolean; onEdit: (e: Row) => void }) {
  const p = useSignal(prefs);
  const entries = useLive(() => entriesForDate(date), [date]) || [];
  const tt = useLive(() => (overlay ? slotsForDate(date) : Promise.resolve({ key: null, slots: [] as Row[] })), [date, overlay]);
  const classes = useLive(() => table('classes').toArray(), []) || [];
  const [quick, setQuick] = useState('');
  const move = async (i: number, dir: -1 | 1) => {
    const list = entries.map((e, idx) => ({ ...e, order: idx }));
    const j = i + dir;
    if (j < 0 || j >= list.length) return;
    await save('schedule', { id: list[i].id, order: j });
    await save('schedule', { id: list[j].id, order: i });
  };
  const total = entries.reduce((s, e) => s + (e.start && e.end ? spanMinutes(e.start, e.end) : 0), 0);
  return (
    <div class="grid-2" style={{ gridTemplateColumns: 'minmax(0, 2fr) minmax(0, 1fr)' }}>
      <Card variant="veil">
        {(p.dayStart || p.dayEnd) && <div class="small muted" style={{ marginBottom: 10 }}>Your day: {p.dayStart ? fmtTime(p.dayStart) : '—'} to {p.dayEnd ? fmtTime(p.dayEnd) : '—'}</div>}
        <form class="hstack" style={{ flexWrap: 'nowrap', marginBottom: 14 }} onSubmit={async (e) => { e.preventDefault(); if (!quick.trim()) return; await save('schedule', { title: quick.trim(), date, order: entries.length, recurring: 0 }); setQuick(''); }}>
          <input class="input" value={quick} placeholder="Quick add an activity (add times by opening it)" aria-label="Quick add activity" onInput={(e) => setQuick((e.target as HTMLInputElement).value)} />
          <Button type="submit" icon="plus" iconOnly label="Add activity" />
        </form>
        {!entries.length && !(tt?.slots.length) ? <Empty icon="planner" title="An open day" text="Add your own activities and times. VEDA never fills your day for you." /> : (
          <div>
            {mergeTimeline(entries, tt?.slots || []).map((item) => item.kind === 'slot' ? (
              <div class="block block--overlay" style={{ '--c': classes.find((c) => c.id === item.r.classId)?.color || 'var(--line)' } as any}>
                <span class="time-col">{fmtTime(item.r.start)}{item.r.end ? ` – ${fmtTime(item.r.end)}` : ''}</span>
                <div class="grow"><b>{item.r.kind === 'break' ? item.r.label || 'Break' : classes.find((c) => c.id === item.r.classId)?.name || item.r.label || 'Class'}</b><div class="xs muted">Timetable{item.r.room ? ' · ' + item.r.room : ''}</div></div>
              </div>
            ) : (
              <div class="block" style={{ '--c': item.r.color || 'var(--accent)' } as any}>
                <span class="time-col">{item.r.start ? fmtTime(item.r.start) : 'Any time'}{item.r.end ? ` – ${fmtTime(item.r.end)}` : ''}</span>
                <div class="grow" style={{ cursor: 'pointer', minWidth: 0 }} onClick={() => onEdit(item.r)}>
                  <b>{item.r.title}</b>
                  <div class="xs muted">{item.r.repeat ? '↻ ' + describeRepeat(item.r.repeat) : ''}{item.r.start && item.r.end ? (item.r.repeat ? ' · ' : '') + fmtDuration(spanMinutes(item.r.start, item.r.end)) : ''}</div>
                  {item.r.notes && <div class="small muted" style={{ marginTop: 4, whiteSpace: 'pre-wrap' }}>{item.r.notes}</div>}
                </div>
                <div class="hstack" style={{ gap: 0, alignSelf: 'center' }}>
                  {!item.r.start && <>
                    <Button size="sm" variant="quiet" iconOnly icon="arrowUp" label="Move up" onClick={() => move(entries.indexOf(item.r), -1)} />
                    <Button size="sm" variant="quiet" iconOnly icon="arrowDown" label="Move down" onClick={() => move(entries.indexOf(item.r), 1)} />
                  </>}
                  <Menu items={[
                    { label: 'Edit', icon: 'edit', run: () => onEdit(item.r) },
                    { label: 'Duplicate', icon: 'copy', run: () => save('schedule', { ...item.r, id: undefined, date, repeat: null, recurring: 0, exdates: [] }) },
                    item.r.repeat && { label: 'Remove from this day only', icon: 'x', run: () => save('schedule', { id: item.r.id, exdates: [...(item.r.exdates || []), date] }) },
                    { label: item.r.repeat ? 'Delete every repeat' : 'Delete', icon: 'trash', danger: true, run: async () => { if (await confirmDialog({ title: `Delete “${item.r.title}”?`, message: item.r.repeat ? 'This removes it from every day it repeats on.' : undefined, confirm: 'Delete', danger: true })) remove('schedule', item.r.id); } },
                  ]} />
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
      <Card variant="plain" eyebrow="At a glance" title="This day">
        <div class="stack-sm">
          <div class="stat"><span class="stat__value">{entries.length}</span><span class="stat__label">entries</span></div>
          {total > 0 && <div class="stat"><span class="stat__value">{fmtDuration(total)}</span><span class="stat__label">planned time</span></div>}
          {tt?.key && <div class="small muted">Timetable day: {tt.slots.length} period{tt.slots.length === 1 ? '' : 's'}</div>}
        </div>
      </Card>
    </div>
  );
}

function mergeTimeline(entries: Row[], slots: Row[]) {
  const a = entries.map((r) => ({ kind: 'entry' as const, r, t: timeToMin(r.start) }));
  const b = slots.map((r) => ({ kind: 'slot' as const, r, t: timeToMin(r.start) }));
  const timed = [...a.filter((x) => !isNaN(x.t)), ...b].sort((x, y) => x.t - y.t);
  return [...timed, ...a.filter((x) => isNaN(x.t))];
}

function WeekDay({ date, overlay, onEdit, onOpen }: { date: string; overlay: boolean; onEdit: (e: Row) => void; onOpen: () => void }) {
  const entries = useLive(() => entriesForDate(date), [date]) || [];
  const tt = useLive(() => (overlay ? slotsForDate(date) : Promise.resolve({ key: null, slots: [] as Row[] })), [date, overlay]);
  const today = todayKey();
  return (
    <div class={'cal-week__day' + (date === today ? ' today' : '')}>
      <div class="cal-week__head" onClick={onOpen}><b class="small">{WEEKDAYS[parseKey(date).getDay()].slice(0, 3)}</b><span class="serif" style={{ fontSize: 'var(--fs-xl)' }}>{parseKey(date).getDate()}</span></div>
      {!!tt?.slots.length && <span class="xs muted">{tt.slots.filter((s) => s.kind !== 'break').length} class period(s)</span>}
      {!entries.length && <span class="xs muted">No entries</span>}
      {entries.map((e) => (
        <button class="cal-chip" style={{ '--c': e.color || 'var(--accent)', whiteSpace: 'normal' } as any} onClick={() => onEdit(e)}>
          {e.start && <span class="num" style={{ opacity: 0.75 }}>{fmtTime(e.start)}</span>} {e.title}
        </button>
      ))}
    </div>
  );
}

function CopyDay({ from, onClose }: { from: string; onClose: () => void }) {
  const [to, setTo] = useState(addDays(from, 1));
  const [busy, setBusy] = useState(false);
  return (
    <Modal title="Copy this day's schedule" onClose={onClose} actions={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={busy || !to || to === from} onClick={async () => {
      setBusy(true);
      const list = await entriesForDate(from);
      for (const [i, e] of list.entries()) await save('schedule', { title: e.title, start: e.start, end: e.end, color: e.color, notes: e.notes, date: to, order: i, repeat: null, recurring: 0 });
      toast(`Copied ${list.length} entr${list.length === 1 ? 'y' : 'ies'} to ${fmtShort(to)}`);
      onClose();
    }}>Copy</Button></>}>
      <p class="muted small">Every entry on {fmtDate(from, { long: true })} will be added to the day you choose as one-off entries. Nothing on that day is removed.</p>
      <div class="field" style={{ marginTop: 12 }}><label for="copy-to">Copy to</label><input id="copy-to" type="date" class="input" value={to} onInput={(e) => setTo((e.target as HTMLInputElement).value)} /></div>
    </Modal>
  );
}

function DayWindow({ onClose }: { onClose: () => void }) {
  const p = useSignal(prefs);
  return (
    <Modal title="Define your day" onClose={onClose} actions={<Button variant="primary" onClick={onClose}>Done</Button>}>
      <p class="muted small">Optional. If you like, note when your day usually starts and ends — VEDA only shows it as a reference, and never schedules anything for you.</p>
      <div class="form-grid" style={{ marginTop: 12 }}>
        <div class="field"><label for="dw-s">Day starts</label><input id="dw-s" type="time" class="input" value={p.dayStart} onInput={(e) => setPrefs({ dayStart: (e.target as HTMLInputElement).value })} /></div>
        <div class="field"><label for="dw-e">Day ends</label><input id="dw-e" type="time" class="input" value={p.dayEnd} onInput={(e) => setPrefs({ dayEnd: (e.target as HTMLInputElement).value })} /></div>
      </div>
      <Button size="sm" variant="quiet" onClick={() => setPrefs({ dayStart: '', dayEnd: '' })}>Clear</Button>
    </Modal>
  );
}
