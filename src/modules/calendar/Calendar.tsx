import { useEffect, useMemo, useState } from 'preact/hooks';
import { table, save, remove, type Row } from '../../data/db';
import { useLive } from '../../lib/hooks';
import { useRoute, navigate, setQuery } from '../../lib/router';
import { prefs } from '../../data/prefs';
import { Button, Card, Drawer, Empty, Modal, PageHead, Seg, SearchInput, confirmDialog, toast, errorToast } from '../../components/ui';
import { FormFields, validateFields, type Field } from '../../components/Form';
import { CategoryManager, useCategories } from '../../components/Categories';
import { calendarItems, type AgendaItem } from '../../app/providers';
import { addDays, addMonths, monthGrid, parseKey, todayKey, MONTHS, WEEKDAYS, weekdayOrder, startOfWeek, toKey, timeToMin } from '../../domain/dates';
import { fmtDate, fmtTime, fmtShort } from '../../domain/format';
import { describeRepeat, occurrences } from '../../domain/recurrence';
import { moduleName } from '../../app/registry';
import { askNotificationPermission } from '../../app/reminders';

type View = 'month' | 'week' | 'day' | 'agenda';

const REMINDERS = [
  { value: '0', label: 'At the start time' }, { value: '5', label: '5 minutes before' }, { value: '15', label: '15 minutes before' }, { value: '30', label: '30 minutes before' },
  { value: '60', label: '1 hour before' }, { value: '1440', label: '1 day before' }, { value: '10080', label: '1 week before' },
];

function eventFields(cats: { value: string; label: string }[]): Field[] {
  return [
    { key: 'title', label: 'Title', type: 'text', required: true, span: 2 },
    { key: 'date', label: 'Date', type: 'date', required: true },
    { key: 'allDay', label: 'All day', type: 'check' },
    { key: 'start', label: 'Start time', type: 'time', show: (v) => !v.allDay, required: true },
    { key: 'end', label: 'End time', type: 'time', show: (v) => !v.allDay, validate: (v, all) => (v && all.start && timeToMin(v) <= timeToMin(all.start) ? 'End time must be after the start time.' : null) },
    { key: 'categoryId', label: 'Category', type: 'select', options: cats },
    { key: 'color', label: 'Colour (overrides category)', type: 'color' },
    { key: 'location', label: 'Location', type: 'text', span: 2 },
    { key: 'repeat', label: 'Repeat', type: 'repeat' },
    { key: 'reminder', label: 'Reminder', type: 'select', options: REMINDERS, hint: 'Reminders appear while VEDA is open in a tab or installed as an app.' },
    { key: 'notes', label: 'Notes / description', type: 'textarea' },
  ];
}

export default function Calendar() {
  const r = useRoute();
  const ws = prefs.value.weekStart;
  const [view, setView] = useState<View>((r.query.view as View) || 'month');
  const [cursor, setCursor] = useState<string>(r.query.date || todayKey());
  const [editing, setEditing] = useState<{ ev: Partial<Row>; occ?: string; scope?: 'one' | 'following' | 'all' } | null>(null);
  const [scopeAsk, setScopeAsk] = useState<{ ev: Row; occ: string; action: 'edit' | 'delete' } | null>(null);
  const [q, setQ] = useState('');
  const [cats, setCats] = useState(false);
  const categories = useCategories('events');

  useEffect(() => {
    if (r.query.date) setCursor(r.query.date);
    if (r.query.view) setView(r.query.view as View);
    if (r.query.new) { setEditing({ ev: { date: r.query.date || cursor, allDay: false, start: '09:00', end: '10:00' } }); setQuery({ new: undefined }); }
    if (r.query.event) table('events').get(r.query.event).then((e) => { if (e) openEvent(e, r.query.date || e.date); setQuery({ event: undefined }); });
  }, [r.query.date, r.query.view, r.query.new, r.query.event]);

  const range = useMemo(() => {
    const d = parseKey(cursor);
    if (view === 'month') { const g = monthGrid(d.getFullYear(), d.getMonth(), ws); return [g[0], g[41]]; }
    if (view === 'week') { const s = startOfWeek(cursor, ws); return [s, addDays(s, 6)]; }
    if (view === 'day') return [cursor, cursor];
    return [cursor, addDays(cursor, 60)];
  }, [view, cursor, ws]);
  const items = useLive(() => calendarItems(range[0], range[1]), [range[0], range[1]]) || [];
  const byDay = useMemo(() => { const m: Record<string, AgendaItem[]> = {}; for (const i of items) (m[i.date] ||= []).push(i); return m; }, [items]);

  const openEvent = (e: Row, occ: string) => {
    if (e.repeat) setScopeAsk({ ev: e, occ, action: 'edit' });
    else setEditing({ ev: e, occ, scope: 'all' });
  };
  const openItem = (i: AgendaItem) => {
    if (i.source === 'events') return openEvent(i.record!, i.date);
    const [path, qs] = i.route.split('?');
    navigate(path, Object.fromEntries(new URLSearchParams(qs || '')));
  };
  const step = (n: number) => {
    if (view === 'month') setCursor(addMonths(cursor, n, 1));
    else if (view === 'week') setCursor(addDays(cursor, 7 * n));
    else if (view === 'agenda') setCursor(addDays(cursor, 30 * n));
    else setCursor(addDays(cursor, n));
  };
  const d = parseKey(cursor);
  const title = view === 'month' ? `${MONTHS[d.getMonth()]} ${d.getFullYear()}`
    : view === 'week' ? `${fmtShort(range[0])} – ${fmtShort(range[1])}, ${parseKey(range[1]).getFullYear()}`
    : view === 'day' ? fmtDate(cursor, { long: true, weekday: true }) : `From ${fmtDate(cursor, { long: true })}`;

  return (
    <div>
      <PageHead title={moduleName('calendar')}>
        <Button icon="settings" onClick={() => setCats(true)}>Categories</Button>
        <Button variant="primary" icon="plus" onClick={() => setEditing({ ev: { date: view === 'month' ? todayKey() : cursor, allDay: false, start: '09:00', end: '10:00' } })}>New event</Button>
      </PageHead>
      <div class="toolbar">
        <div class="hstack" style={{ gap: 4 }}>
          <Button size="sm" iconOnly icon="chevL" label="Previous" onClick={() => step(-1)} />
          <Button size="sm" onClick={() => setCursor(todayKey())}>Today</Button>
          <Button size="sm" iconOnly icon="chevR" label="Next" onClick={() => step(1)} />
        </div>
        <h2 style={{ fontSize: 'var(--fs-xl)', minWidth: 200 }} aria-live="polite">{title}</h2>
        <span class="grow" />
        <select class="select" style={{ width: 'auto' }} aria-label="Month" value={d.getMonth()} onChange={(e) => setCursor(`${d.getFullYear()}-${String(Number((e.target as HTMLSelectElement).value) + 1).padStart(2, '0')}-01`)}>
          {MONTHS.map((m, i) => <option value={i}>{m}</option>)}
        </select>
        <input class="input" type="number" aria-label="Year" style={{ width: 96 }} min={1} max={9999} value={d.getFullYear()}
          onChange={(e) => { const y = Number((e.target as HTMLInputElement).value); if (y >= 1 && y <= 9999) setCursor(`${String(y).padStart(4, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-01`); }} />
        <Seg value={view} onChange={(v) => setView(v)} label="Calendar view" options={[{ id: 'month', label: 'Month' }, { id: 'week', label: 'Week' }, { id: 'day', label: 'Day' }, { id: 'agenda', label: 'Agenda' }]} />
      </div>
      <div class="toolbar"><SearchInput value={q} onInput={setQ} placeholder="Search events (all years)" /></div>
      {q.trim().length >= 2 ? <EventSearch q={q} onOpen={(e) => openEvent(e, e.date)} /> : (
        <>
          {view === 'month' && <MonthView cursor={cursor} byDay={byDay} ws={ws} onDay={(day) => { setCursor(day); setView('day'); }} onItem={openItem} onNew={(day) => setEditing({ ev: { date: day, allDay: true } })} />}
          {view === 'week' && <WeekView start={range[0]} byDay={byDay} onItem={openItem} onDay={(day) => { setCursor(day); setView('day'); }} />}
          {view === 'day' && <DayView day={cursor} items={byDay[cursor] || []} onItem={openItem} onNew={() => setEditing({ ev: { date: cursor, allDay: false, start: '09:00', end: '10:00' } })} />}
          {view === 'agenda' && <Agenda byDay={byDay} onItem={openItem} />}
        </>
      )}
      {categories.length > 0 && (
        <div class="hstack small muted" style={{ marginTop: 14 }}>{categories.map((c) => <span class="hstack" style={{ gap: 6 }}><span class="dot" style={{ background: c.color }} />{c.name}</span>)}</div>
      )}
      {scopeAsk && <ScopeDialog ask={scopeAsk} onClose={() => setScopeAsk(null)} onPick={async (scope) => {
        const { ev, occ, action } = scopeAsk;
        setScopeAsk(null);
        if (action === 'edit') setEditing({ ev: scope === 'all' ? ev : { ...ev, date: occ }, occ, scope });
        else await deleteEvent(ev, occ, scope);
      }} />}
      {editing && <EventDrawer state={editing} categories={categories} onClose={() => setEditing(null)} onAskDelete={(ev, occ) => { setEditing(null); ev.repeat ? setScopeAsk({ ev, occ, action: 'delete' }) : deleteEvent(ev, occ, 'all'); }} />}
      {cats && <CategoryManager scope="events" title="Event categories" onClose={() => setCats(false)} usage={(id) => table('events').filter((e) => e.categoryId === id).count()} />}
    </div>
  );
}

function ScopeDialog({ ask, onClose, onPick }: { ask: { ev: Row; occ: string; action: string }; onClose: () => void; onPick: (s: 'one' | 'following' | 'all') => void }) {
  const verb = ask.action === 'edit' ? 'Edit' : 'Delete';
  return (
    <Modal title={`${verb} a repeating event`} onClose={onClose}>
      <p class="muted small">“{ask.ev.title}” · {describeRepeat(ask.ev.repeat)}</p>
      <div class="stack-sm" style={{ marginTop: 14 }}>
        <Button onClick={() => onPick('one')}>{verb} only {fmtDate(ask.occ, { long: true })}</Button>
        <Button onClick={() => onPick('following')} disabled={ask.occ === ask.ev.date && ask.action === 'edit' ? false : false}>{verb} this and following events</Button>
        <Button variant={ask.action === 'delete' ? 'danger' : 'primary'} onClick={() => onPick('all')}>{verb} all events in the series</Button>
      </div>
    </Modal>
  );
}

async function deleteEvent(ev: Row, occ: string, scope: 'one' | 'following' | 'all') {
  if (scope === 'all') {
    if (!(await confirmDialog({ title: `Delete “${ev.title}”?`, message: ev.repeat ? 'Every occurrence in this series will be deleted.' : 'This cannot be undone.', confirm: 'Delete', danger: true }))) return;
    await remove('events', ev.id);
  } else if (scope === 'one') {
    await save('events', { id: ev.id, exdates: [...(ev.exdates || []), occ] });
  } else {
    if (occ <= ev.date) await remove('events', ev.id);
    else await save('events', { id: ev.id, repeat: { ...ev.repeat, until: addDays(occ, -1), count: undefined } });
  }
  toast('Deleted');
}

function EventDrawer({ state, categories, onClose, onAskDelete }: { state: { ev: Partial<Row>; occ?: string; scope?: 'one' | 'following' | 'all' }; categories: Row[]; onClose: () => void; onAskDelete: (ev: Row, occ: string) => void }) {
  const original = state.ev;
  const scope = state.scope || 'all';
  const [v, setV] = useState<Record<string, any>>({ ...original, ...(scope === 'one' ? { repeat: null } : {}) });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const fields = eventFields(categories.map((c) => ({ value: c.id, label: c.name })));
  const isNew = !original.id;
  const submit = async () => {
    const errs = validateFields(fields, v);
    setErrors(errs);
    if (Object.keys(errs).length) return;
    const data = { ...v };
    if (data.allDay) { data.start = null; data.end = null; }
    if (data.reminder) askNotificationPermission();
    try {
      if (isNew || scope === 'all') {
        await save('events', data);
      } else if (scope === 'one') {
        const series = await table('events').get(original.id!);
        await save('events', { id: series!.id, exdates: [...(series!.exdates || []), state.occ] });
        const { id, createdAt, updatedAt, exdates, ...rest } = data;
        await save('events', { ...rest, repeat: null, seriesId: series!.id });
      } else {
        const series = await table('events').get(original.id!);
        const { id, createdAt, updatedAt, ...rest } = data;
        if (state.occ! <= series!.date) await save('events', { ...data, id: series!.id });
        else {
          await save('events', { id: series!.id, repeat: { ...series!.repeat, until: addDays(state.occ!, -1), count: undefined } });
          await save('events', { ...rest, exdates: (series!.exdates || []).filter((x: string) => x >= state.occ!) });
        }
      }
      toast(isNew ? 'Event created' : 'Event saved');
      onClose();
    } catch (e) { errorToast(e, 'Could not save event'); }
  };
  return (
    <Drawer title={isNew ? 'New event' : scope === 'one' ? 'Edit this occurrence' : scope === 'following' ? 'Edit this and following' : 'Edit event'} onClose={onClose}
      foot={<>
        <div>{!isNew && <Button variant="danger" icon="trash" onClick={() => onAskDelete(original as Row, state.occ || original.date)}>Delete</Button>}</div>
        <div class="hstack"><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={submit}>{isNew ? 'Create' : 'Save'}</Button></div>
      </>}>
      <form onSubmit={(e) => { e.preventDefault(); submit(); }} noValidate>
        <FormFields fields={scope === 'one' ? fields.filter((f) => f.key !== 'repeat') : fields} value={v} errors={errors} onChange={(p) => setV((x) => ({ ...x, ...p }))} />
        <button type="submit" class="sr-only" tabIndex={-1}>Save</button>
      </form>
    </Drawer>
  );
}

function ItemChip({ i, onClick }: { i: AgendaItem; onClick: () => void }) {
  return (
    <button class={'cal-chip' + (i.done ? ' done' : '')} style={{ '--c': i.color || 'var(--accent)' } as any} onClick={(e) => { e.stopPropagation(); onClick(); }} title={`${i.title}${i.time ? ' · ' + fmtTime(i.time) : ''} (${i.sourceLabel})`}>
      {i.time && <span class="num" style={{ opacity: 0.75 }}>{fmtTime(i.time).replace(':00', '')}</span>}{i.title}
    </button>
  );
}

function MonthView({ cursor, byDay, ws, onDay, onItem, onNew }: { cursor: string; byDay: Record<string, AgendaItem[]>; ws: number; onDay: (d: string) => void; onItem: (i: AgendaItem) => void; onNew: (d: string) => void }) {
  const d = parseKey(cursor);
  const grid = monthGrid(d.getFullYear(), d.getMonth(), ws);
  const today = todayKey();
  return (
    <div class="cal-month" role="grid" aria-label={`${MONTHS[d.getMonth()]} ${d.getFullYear()}`}>
      {weekdayOrder(ws).map((w) => <div class="cal-month__wd" role="columnheader">{WEEKDAYS[w].slice(0, 3)}</div>)}
      {grid.map((day) => {
        const list = byDay[day] || [];
        const out = parseKey(day).getMonth() !== d.getMonth();
        return (
          <div role="gridcell" tabIndex={0} class={'cal-cell' + (out ? ' out' : '') + (day === today ? ' today' : '')} onClick={() => onDay(day)} onDblClick={() => onNew(day)}
            onKeyDown={(e) => { if (e.key === 'Enter') onDay(day); }} aria-label={`${fmtDate(day, { long: true })}, ${list.length} item(s)`}>
            <span class="cal-cell__n">{parseKey(day).getDate()}</span>
            {list.slice(0, 3).map((i) => <ItemChip i={i} onClick={() => onItem(i)} />)}
            {list.length > 3 && <button class="cal-more" onClick={(e) => { e.stopPropagation(); onDay(day); }}>+{list.length - 3} more</button>}
          </div>
        );
      })}
    </div>
  );
}

function WeekView({ start, byDay, onItem, onDay }: { start: string; byDay: Record<string, AgendaItem[]>; onItem: (i: AgendaItem) => void; onDay: (d: string) => void }) {
  const today = todayKey();
  return (
    <div class="cal-week">
      {Array.from({ length: 7 }, (_, i) => addDays(start, i)).map((day) => {
        const list = byDay[day] || [];
        return (
          <div class={'cal-week__day' + (day === today ? ' today' : '')}>
            <div class="cal-week__head" onClick={() => onDay(day)}><b class="small">{WEEKDAYS[parseKey(day).getDay()].slice(0, 3)}</b><span class="serif" style={{ fontSize: 'var(--fs-xl)' }}>{parseKey(day).getDate()}</span></div>
            {!list.length && <span class="xs muted">—</span>}
            {list.map((i) => <ItemChip i={i} onClick={() => onItem(i)} />)}
          </div>
        );
      })}
    </div>
  );
}

function DayView({ day, items, onItem, onNew }: { day: string; items: AgendaItem[]; onItem: (i: AgendaItem) => void; onNew: () => void }) {
  const allDay = items.filter((i) => !i.time);
  const timed = items.filter((i) => i.time);
  return (
    <Card>
      {!items.length ? <Empty icon="calendar" title="Nothing on this day" action={<Button variant="primary" onClick={onNew}>Add event</Button>} /> : (
        <div class="list">
          {allDay.map((i) => <ItemRow i={i} onClick={() => onItem(i)} />)}
          {timed.map((i) => <ItemRow i={i} onClick={() => onItem(i)} />)}
        </div>
      )}
    </Card>
  );
}

function ItemRow({ i, onClick }: { i: AgendaItem; onClick: () => void }) {
  return (
    <div class={'row row--click' + (i.done ? ' done' : '')} onClick={onClick}>
      <span class="time-col">{i.time ? `${fmtTime(i.time)}${i.endTime ? '–' + fmtTime(i.endTime) : ''}` : 'All day'}</span>
      <span class="dot" style={{ background: i.color || 'var(--accent)' }} />
      <div class="row__main"><div class="row__title">{i.title}</div><div class="row__meta">{i.sourceLabel}{i.record?.location ? ' · ' + i.record.location : ''}{i.record?.repeat ? ' · ↻ ' + describeRepeat(i.record.repeat) : ''}</div></div>
    </div>
  );
}

function Agenda({ byDay, onItem }: { byDay: Record<string, AgendaItem[]>; onItem: (i: AgendaItem) => void }) {
  const days = Object.keys(byDay).sort();
  if (!days.length) return <Card><Empty icon="calendar" title="Nothing in the next 60 days" /></Card>;
  return (
    <Card>
      {days.map((day) => (
        <div class="agenda__day">
          <div><div class="serif" style={{ fontSize: 'var(--fs-xl)' }}>{parseKey(day).getDate()} {MONTHS[parseKey(day).getMonth()].slice(0, 3)}</div><div class="xs muted">{WEEKDAYS[parseKey(day).getDay()]}</div></div>
          <div class="list">{byDay[day].map((i) => <ItemRow i={i} onClick={() => onItem(i)} />)}</div>
        </div>
      ))}
    </Card>
  );
}

function EventSearch({ q, onOpen }: { q: string; onOpen: (e: Row) => void }) {
  const n = q.toLowerCase();
  const evs = useLive(() => table('events').filter((e) => [e.title, e.notes, e.location].some((s) => s?.toLowerCase().includes(n))).toArray(), [n]) || [];
  return (
    <Card title={`${evs.length} matching event${evs.length === 1 ? '' : 's'}`}>
      {!evs.length ? <Empty small title="No events match" /> : (
        <div class="list">{evs.sort((a, b) => a.date.localeCompare(b.date)).map((e) => (
          <div class="row row--click" onClick={() => onOpen(e)}>
            <span class="time-col">{fmtDate(e.date)}</span>
            <div class="row__main"><div class="row__title">{e.title}</div><div class="row__meta">{e.repeat ? '↻ ' + describeRepeat(e.repeat) : e.allDay ? 'All day' : fmtTime(e.start)}</div></div>
          </div>
        ))}</div>
      )}
    </Card>
  );
}
