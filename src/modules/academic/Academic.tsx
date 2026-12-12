import { useEffect, useState } from 'preact/hooks';
import { table, save, type Row } from '../../data/db';
import { useLive, useTick } from '../../lib/hooks';
import { useRoute, navigate, setQuery } from '../../lib/router';
import { Button, Card, Empty, PageHead, SearchInput, Seg, Tabs, Menu, toast, confirmDialog } from '../../components/ui';
import { RecordDrawer, type Field } from '../../components/Form';
import { AttachmentsField } from '../../components/Attachments';
import { Materials, LinkedMaterials } from './Materials';
import { Timetable } from './Timetable';
import { Grades } from './Grades';
import { slotsForDate } from './timetableLogic';
import { PRIORITIES, sortTasks, setTaskDone } from '../tasks/logic';
import { fmtShort, fmtDate, fmtTime, relDay, countdown } from '../../domain/format';
import { todayKey, addDays } from '../../domain/dates';
import { moduleName } from '../../app/registry';
import { KindBadge } from '../../components/Files';

type Sub = 'overview' | 'classes' | 'timetable' | 'assignments' | 'exams' | 'materials' | 'grades' | 'terms';
const SUBS: { id: Sub; label: string }[] = [
  { id: 'overview', label: 'Overview' }, { id: 'classes', label: 'Classes' }, { id: 'timetable', label: 'Timetable' }, { id: 'assignments', label: 'Assignments' },
  { id: 'exams', label: 'Exams' }, { id: 'materials', label: 'Materials' }, { id: 'grades', label: 'Grades' }, { id: 'terms', label: 'Terms' },
];

export default function Academic() {
  const r = useRoute();
  const sub = (SUBS.find((s) => s.id === r.parts[1])?.id || 'overview') as Sub;
  return (
    <div>
      <PageHead title={moduleName('academic')} />
      <Tabs tabs={SUBS} value={sub} onChange={(v) => navigate(v === 'overview' ? 'academic' : `academic/${v}`)} label="Academic sections" />
      {sub === 'overview' && <Overview />}
      {sub === 'classes' && <Classes />}
      {sub === 'timetable' && <Timetable />}
      {sub === 'assignments' && <Assignments />}
      {sub === 'exams' && <Exams />}
      {sub === 'materials' && <Materials />}
      {sub === 'grades' && <Grades />}
      {sub === 'terms' && <Terms />}
    </div>
  );
}

/* ───────── Overview ───────── */
function Overview() {
  useTick(60000);
  const today = todayKey();
  const tt = useLive(() => slotsForDate(today), [today]);
  const classes = useLive(() => table('classes').toArray(), []) || [];
  const asg = useLive(() => table('assignments').filter((a) => !a.done).toArray(), []) || [];
  const exams = useLive(() => table('exams').where('date').aboveOrEqual(today).sortBy('date'), [today]) || [];
  const mats = useLive(() => table('materials').orderBy('createdAt').reverse().limit(6).toArray(), []) || [];
  const cls = (id: string) => classes.find((c) => c.id === id);
  if (!classes.length && !asg.length && !exams.length && !mats.length) {
    return <Card><Empty icon="academic" title="Set up your Academic Center" text="Nothing is pre-filled. Start by adding your classes or subjects, then your own timetable, assignments and exams." action={<div class="hstack" style={{ justifyContent: 'center' }}><Button variant="primary" onClick={() => navigate('academic/classes', { new: '1' })}>Add a class</Button><Button onClick={() => navigate('academic/terms')}>Set up terms</Button></div>} /></Card>;
  }
  return (
    <div class="grid-2 study-desk">
      <Card variant="veil" eyebrow="On the desk today" title="Timetable" actions={<a class="btn btn--quiet btn--sm" href="#/academic/timetable">Timetable</a>}>
        {!tt?.slots.length ? <p class="small muted">{tt?.key ? 'No periods set up for today.' : 'No school today, or your timetable isn’t set up yet.'}</p> : (
          <div class="list">{tt.slots.map((s) => (
            <div class="row"><span class="time-col">{fmtTime(s.start)}–{fmtTime(s.end)}</span><span class="dot" style={{ background: s.kind === 'break' ? 'var(--line)' : cls(s.classId)?.color }} /><div class="row__main"><div class="row__title">{s.kind === 'break' ? s.label || 'Break' : cls(s.classId)?.name || s.label}</div>{(s.room || cls(s.classId)?.room) && <div class="row__meta">{s.room || cls(s.classId)?.room}</div>}</div></div>
          ))}</div>
        )}
      </Card>
      <Card eyebrow="Counting down" title="Upcoming exams" actions={<a class="btn btn--quiet btn--sm" href="#/academic/exams">All exams</a>}>
        {!exams.length ? <p class="small muted">No upcoming exams.</p> : <div class="list">{exams.slice(0, 5).map((e) => (
          <div class="row row--click" onClick={() => navigate('academic/exams', { open: e.id })}><span class="dot" style={{ background: cls(e.classId)?.color }} /><div class="row__main"><div class="row__title">{e.title}</div><div class="row__meta">{cls(e.classId)?.name} · {fmtShort(e.date)}</div></div><span class="chip">{countdown(e.date, e.time)}</span></div>
        ))}</div>}
      </Card>
      <Card variant="plain" eyebrow="To hand in" title="Assignments due" actions={<a class="btn btn--quiet btn--sm" href="#/academic/assignments">All</a>}>
        {!asg.length ? <p class="small muted">Nothing outstanding.</p> : <div class="list">{asg.sort((a, b) => (a.due || '9').localeCompare(b.due || '9')).slice(0, 6).map((a) => (
          <div class="row"><input type="checkbox" class="tick" aria-label={`Mark ${a.title} done`} onChange={() => save('assignments', { id: a.id, done: true })} />
            <div class="row__main" style={{ cursor: 'pointer' }} onClick={() => navigate('academic/assignments', { open: a.id })}><div class="row__title">{a.title}</div><div class="row__meta">{cls(a.classId)?.name}{a.due && <span class={a.due < today ? 'badge-high' : ''}>{relDay(a.due)}</span>}</div></div></div>
        ))}</div>}
      </Card>
      <Card variant="plain" eyebrow="From the archive" title="Recent materials" actions={<a class="btn btn--quiet btn--sm" href="#/academic/materials">Library</a>}>
        {!mats.length ? <p class="small muted">No study materials uploaded yet.</p> : <div class="list">{mats.map((m) => (
          <div class="row row--click" onClick={() => navigate('academic/materials', { open: m.id })}><KindBadge kind={m.kind} name={m.fileName} /><div class="row__main"><div class="row__title">{m.name}</div><div class="row__meta">{cls(m.classId)?.name || 'Unfiled'}</div></div></div>
        ))}</div>}
      </Card>
    </div>
  );
}

/* ───────── Classes ───────── */
function WeightsEditor({ value, onChange }: { value: { name: string; weight: number }[]; onChange: (v: any[]) => void }) {
  const list = value || [];
  const total = list.reduce((s, w) => s + (Number(w.weight) || 0), 0);
  return (
    <div class="stack-sm">
      {list.map((w, i) => (
        <div class="hstack" style={{ flexWrap: 'nowrap' }}>
          <input class="input grow" aria-label="Category name" placeholder="e.g. Homework, Tests" value={w.name} onInput={(e) => onChange(list.map((x, j) => (j === i ? { ...x, name: (e.target as HTMLInputElement).value } : x)))} />
          <input class="input num" type="number" min={0} max={100} aria-label="Weight percent" style={{ width: 90 }} value={w.weight} onInput={(e) => onChange(list.map((x, j) => (j === i ? { ...x, weight: Number((e.target as HTMLInputElement).value) } : x)))} />
          <span class="small muted">%</span>
          <Button size="sm" variant="quiet" iconOnly icon="x" label="Remove" onClick={() => onChange(list.filter((_, j) => j !== i))} />
        </div>
      ))}
      <div class="spread"><Button size="sm" icon="plus" onClick={() => onChange([...list, { name: '', weight: 0 }])}>Add weighted category</Button>{!!list.length && <span class={'small ' + (total === 100 ? 'muted' : 'badge-med')}>Total {total}%{total !== 100 ? ' (will be re-scaled to 100%)' : ''}</span>}</div>
    </div>
  );
}

const classFields: Field[] = [
  { key: 'name', label: 'Class or subject', type: 'text', required: true, span: 2 },
  { key: 'code', label: 'Code (optional)', type: 'text' },
  { key: 'color', label: 'Colour', type: 'color' },
  { key: 'teacher', label: 'Teacher / instructor', type: 'text' },
  { key: 'room', label: 'Room', type: 'text' },
  { key: 'yearId', label: 'Academic year', type: 'ref', refTable: 'years', refLabel: 'name' },
  { key: 'termId', label: 'Term', type: 'ref', refTable: 'terms', refLabel: 'name' },
  { key: 'description', label: 'Description', type: 'textarea' },
  { key: 'weights', label: 'Grade weights (optional)', type: 'custom', render: (v, set) => <WeightsEditor value={v} onChange={set} />, hint: 'Used by the class grade calculator in Grades.' },
  { key: 'notes', label: 'Notes', type: 'textarea' },
];

function Classes() {
  const r = useRoute();
  const [editing, setEditing] = useState<Partial<Row> | null>(null);
  const [show, setShow] = useState<'active' | 'archived'>('active');
  const classes = useLive(() => table('classes').toArray(), []) || [];
  const asg = useLive(() => table('assignments').toArray(), []) || [];
  const exams = useLive(() => table('exams').toArray(), []) || [];
  const mats = useLive(() => table('materials').toArray(), []) || [];
  useEffect(() => {
    if (r.query.new) { setEditing({}); setQuery({ new: undefined }); }
    if (r.query.open) table('classes').get(r.query.open).then((c) => { if (c) setEditing(c); setQuery({ open: undefined }); });
  }, [r.query.new, r.query.open]);
  const list = classes.filter((c) => (show === 'archived' ? c.archived : !c.archived)).sort((a, b) => a.name.localeCompare(b.name));
  const today = todayKey();
  return (
    <div>
      <div class="toolbar">
        <Seg value={show} onChange={setShow} label="Show" options={[{ id: 'active', label: 'Current' }, { id: 'archived', label: 'Archived' }]} />
        <span class="grow" />
        <Button variant="primary" icon="plus" onClick={() => setEditing({})}>Add class</Button>
      </div>
      {!list.length ? <Card><Empty icon="academic" title={show === 'archived' ? 'No archived classes' : 'No classes yet'} text={show === 'archived' ? 'Archived classes keep all their assignments, exams, grades and materials.' : 'Add as many classes or subjects as you have. Nothing is pre-filled.'} action={show === 'active' && <Button variant="primary" onClick={() => setEditing({})}>Add class</Button>} /></Card> : (
        <div class="grid-auto" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))' }}>
          {list.map((c) => (
            <Card class="clickable" onClick={() => setEditing(c)} style={{ borderTop: `4px solid ${c.color || 'var(--accent)'}` }}>
              <div class="spread"><h3 class="card__title">{c.name}</h3>{c.code && <span class="chip chip--outline">{c.code}</span>}</div>
              <div class="row__meta" style={{ marginTop: 6 }}>{c.teacher && <span>{c.teacher}</span>}{c.room && <span>Room {c.room}</span>}</div>
              <div class="row__meta" style={{ marginTop: 10 }}>
                <span>{asg.filter((a) => a.classId === c.id && !a.done).length} open assignments</span>
                <span>{exams.filter((e) => e.classId === c.id && e.date >= today).length} upcoming exams</span>
                <span>{mats.filter((m) => m.classId === c.id).length} materials</span>
              </div>
            </Card>
          ))}
        </div>
      )}
      {editing && (
        <RecordDrawer tableName="classes" title={editing.id ? 'Edit class' : 'Add class'} fields={classFields} wide initial={{ weights: [], ...editing }} onClose={() => setEditing(null)}
          beforeDelete={async (c) => {
            const n = asg.filter((a) => a.classId === c.id).length + exams.filter((e) => e.classId === c.id).length + mats.filter((m) => m.classId === c.id).length;
            return confirmDialog({ title: `Delete “${c.name}”?`, message: n ? `${n} assignment(s), exam(s) and material(s) belong to this class. They will be kept but no longer linked to a class. Consider archiving instead.` : 'This cannot be undone.', confirm: 'Delete class', danger: true });
          }}
          extraFoot={editing.id ? <Button size="sm" icon="archive" onClick={async () => { await save('classes', { id: editing.id, archived: !editing.archived }); toast(editing.archived ? 'Class restored' : 'Class archived — everything is kept'); setEditing(null); }}>{editing.archived ? 'Unarchive' : 'Archive'}</Button> : null}>
          {() => editing.id ? (
            <>
              <LinkedMaterials type="classes" id={editing.id} classId={editing.id} />
              <p class="xs muted" style={{ marginTop: 8 }}>All materials filed under this class are also in Materials → {editing.name}.</p>
            </>
          ) : null}
        </RecordDrawer>
      )}
    </div>
  );
}

/* ───────── Assignments ───────── */
const assignmentFields: Field[] = [
  { key: 'title', label: 'Assignment', type: 'text', required: true, span: 2 },
  { key: 'classId', label: 'Class', type: 'ref', refTable: 'classes', refLabel: 'name', refFilter: (c) => !c.archived },
  { key: 'priority', label: 'Priority', type: 'select', options: PRIORITIES },
  { key: 'due', label: 'Due date', type: 'date' },
  { key: 'dueTime', label: 'Due time', type: 'time', show: (v) => !!v.due },
  { key: 'description', label: 'Description', type: 'textarea' },
  { key: 'done', label: 'Completed', type: 'check' },
  { key: 'grade', label: 'Grade (optional)', type: 'text', placeholder: 'e.g. 92%, A-, 18/20' },
  { key: 'notes', label: 'Notes', type: 'textarea' },
  { key: 'attachmentIds', label: 'Attachments (optional)', type: 'custom', render: (v, set) => <AttachmentsField value={v || []} onChange={set} /> },
];

function Assignments() {
  const r = useRoute();
  const [editing, setEditing] = useState<Partial<Row> | null>(null);
  const [cls, setCls] = useState('');
  const [status, setStatus] = useState<'open' | 'done' | 'all'>('open');
  const [pri, setPri] = useState('');
  const [when, setWhen] = useState('');
  const [q, setQ] = useState('');
  const list = useLive(() => table('assignments').toArray(), []) || [];
  const classes = useLive(() => table('classes').toArray(), []) || [];
  useEffect(() => {
    if (r.query.new) { setEditing({ priority: 'none' }); setQuery({ new: undefined }); }
    if (r.query.open) table('assignments').get(r.query.open).then((a) => { if (a) setEditing(a); setQuery({ open: undefined }); });
  }, [r.query.new, r.query.open]);
  const today = todayKey();
  const shown = list.filter((a) => (status === 'all' || (status === 'done' ? a.done : !a.done)) && (!cls || a.classId === cls) && (!pri || a.priority === pri)
    && (!when || (when === 'overdue' ? a.due && a.due < today && !a.done : when === 'week' ? a.due && a.due >= today && a.due <= addDaysSafe(today, 7) : when === 'nodate' ? !a.due : true))
    && (!q || [a.title, a.description, a.notes].some((s) => s?.toLowerCase().includes(q.toLowerCase()))))
    .sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
  return (
    <div>
      <div class="toolbar">
        <SearchInput value={q} onInput={setQ} placeholder="Search assignments" />
        <select class="select" style={{ width: 'auto' }} aria-label="Class" value={cls} onChange={(e) => setCls((e.target as HTMLSelectElement).value)}><option value="">All classes</option>{classes.map((c) => <option value={c.id}>{c.name}</option>)}</select>
        <select class="select" style={{ width: 'auto' }} aria-label="Due" value={when} onChange={(e) => setWhen((e.target as HTMLSelectElement).value)}><option value="">Any due date</option><option value="overdue">Overdue</option><option value="week">Due within 7 days</option><option value="nodate">No due date</option></select>
        <select class="select" style={{ width: 'auto' }} aria-label="Priority" value={pri} onChange={(e) => setPri((e.target as HTMLSelectElement).value)}><option value="">Any priority</option>{PRIORITIES.map((p) => <option value={p.value}>{p.label}</option>)}</select>
        <Seg value={status} onChange={setStatus} label="Completion" options={[{ id: 'open', label: 'To do' }, { id: 'done', label: 'Done' }, { id: 'all', label: 'All' }]} />
        <span class="grow" />
        <Button variant="primary" icon="plus" onClick={() => setEditing({ priority: 'none', classId: cls || null })}>New assignment</Button>
      </div>
      <Card variant="plain">
        {!shown.length ? <Empty icon="academic" title={list.length ? 'No assignments match' : 'No assignments yet'} action={<Button variant="primary" onClick={() => setEditing({ priority: 'none' })}>New assignment</Button>} /> : (
          <div class="list">{shown.map((a) => {
            const c = classes.find((x) => x.id === a.classId);
            return (
              <div class={'row' + (a.done ? ' done' : '')}>
                <input type="checkbox" class="tick" checked={!!a.done} aria-label={`Mark ${a.title} ${a.done ? 'not done' : 'done'}`} onChange={(e) => save('assignments', { id: a.id, done: (e.target as HTMLInputElement).checked })} />
                <span class="dot" style={{ background: c?.color }} />
                <div class="row__main" style={{ cursor: 'pointer' }} onClick={() => setEditing(a)}>
                  <div class="row__title">{a.title}</div>
                  <div class="row__meta">{c && <span>{c.name}</span>}{a.priority && a.priority !== 'none' && <span class="hstack" style={{ gap: 5 }}><span class={`pri pri--${a.priority}`} />{a.priority}</span>}
                    {a.due && <span class={!a.done && a.due < today ? 'badge-high' : ''}>{fmtShort(a.due)}{a.dueTime ? ' ' + fmtTime(a.dueTime) : ''} · {a.done ? 'done' : relDay(a.due)}</span>}{a.grade && <span>Grade {a.grade}</span>}</div>
                </div>
              </div>
            );
          })}</div>
        )}
      </Card>
      {editing && <RecordDrawer tableName="assignments" title={editing.id ? 'Edit assignment' : 'New assignment'} fields={assignmentFields} wide initial={{ attachmentIds: [], ...editing }} onClose={() => setEditing(null)}>
        {(v) => editing.id ? <LinkedMaterials type="assignments" id={editing.id} classId={v.classId} /> : <p class="small muted" style={{ marginTop: 18 }}>Save the assignment to attach study materials from your library.</p>}
      </RecordDrawer>}
    </div>
  );
}
const addDaysSafe = addDays;

/* ───────── Exams ───────── */
const examFields: Field[] = [
  { key: 'title', label: 'Exam', type: 'text', required: true, span: 2 },
  { key: 'classId', label: 'Class', type: 'ref', refTable: 'classes', refLabel: 'name', refFilter: (c) => !c.archived },
  { key: 'status', label: 'Preparation status', type: 'select', required: true, options: [{ value: 'not-started', label: 'Not started' }, { value: 'preparing', label: 'Preparing' }, { value: 'ready', label: 'Ready' }, { value: 'done', label: 'Exam taken' }] },
  { key: 'date', label: 'Date', type: 'date', required: true },
  { key: 'time', label: 'Time', type: 'time' },
  { key: 'location', label: 'Location', type: 'text', span: 2 },
  { key: 'resources', label: 'Study resources (links, chapters…)', type: 'textarea' },
  { key: 'notes', label: 'Notes', type: 'textarea' },
  { key: 'result', label: 'Result (optional)', type: 'text', show: (v) => v.status === 'done' },
];

function Exams() {
  const r = useRoute();
  useTick(60000);
  const [editing, setEditing] = useState<Partial<Row> | null>(null);
  const [show, setShow] = useState<'upcoming' | 'past'>('upcoming');
  const exams = useLive(() => table('exams').toArray(), []) || [];
  const classes = useLive(() => table('classes').toArray(), []) || [];
  const prep = useLive(() => table('tasks').filter((t) => !!t.examId).toArray(), []) || [];
  useEffect(() => {
    if (r.query.new) { setEditing({ status: 'not-started' }); setQuery({ new: undefined }); }
    if (r.query.open) table('exams').get(r.query.open).then((e) => { if (e) setEditing(e); setQuery({ open: undefined }); });
  }, [r.query.new, r.query.open]);
  const today = todayKey();
  const list = exams.filter((e) => (show === 'upcoming' ? e.date >= today : e.date < today)).sort((a, b) => (show === 'upcoming' ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date)));
  return (
    <div>
      <div class="toolbar">
        <Seg value={show} onChange={setShow} label="Show" options={[{ id: 'upcoming', label: 'Upcoming' }, { id: 'past', label: 'Past' }]} />
        <span class="grow" />
        <Button variant="primary" icon="plus" onClick={() => setEditing({ status: 'not-started' })}>New exam</Button>
      </div>
      {!list.length ? <Card><Empty icon="academic" title={show === 'upcoming' ? 'No upcoming exams' : 'No past exams'} action={show === 'upcoming' && <Button variant="primary" onClick={() => setEditing({ status: 'not-started' })}>New exam</Button>} /></Card> : (
        <div class="grid-auto" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(270px, 1fr))' }}>
          {list.map((e) => {
            const c = classes.find((x) => x.id === e.classId);
            const tasks = prep.filter((t) => t.examId === e.id);
            return (
              <Card class="clickable" onClick={() => setEditing(e)} style={{ borderLeft: `4px solid ${c?.color || 'var(--accent)'}` }}>
                <div class="xs muted" style={{ textTransform: 'uppercase', letterSpacing: '.06em', fontWeight: 650 }}>{c?.name || 'No class'}</div>
                <h3 class="card__title" style={{ margin: '4px 0 10px' }}>{e.title}</h3>
                <div class="stat"><span class="stat__value" style={{ fontSize: 'var(--fs-xl)' }}>{e.date >= today ? countdown(e.date, e.time) : fmtDate(e.date)}</span><span class="stat__label">{fmtDate(e.date, { long: true, weekday: true })}{e.time ? ' · ' + fmtTime(e.time) : ''}</span></div>
                <div class="row__meta" style={{ marginTop: 10 }}>
                  <span class={`status status--${e.status === 'ready' || e.status === 'done' ? 'done' : e.status === 'preparing' ? 'pending' : ''}`}>{examFields[2].options!.find((o) => o.value === e.status)?.label}</span>
                  {!!tasks.length && <span>{tasks.filter((t) => t.status === 'done').length}/{tasks.length} prep tasks</span>}
                  {e.result && <span>Result: {e.result}</span>}
                </div>
              </Card>
            );
          })}
        </div>
      )}
      {editing && <RecordDrawer tableName="exams" title={editing.id ? 'Edit exam' : 'New exam'} fields={examFields} wide initial={editing} onClose={() => setEditing(null)}>
        {(v) => editing.id ? <><PrepTasks examId={editing.id} classId={v.classId} /><LinkedMaterials type="exams" id={editing.id} classId={v.classId} /></> : <p class="small muted" style={{ marginTop: 18 }}>Save the exam to add preparation tasks and attach study materials.</p>}
      </RecordDrawer>}
    </div>
  );
}

function PrepTasks({ examId, classId }: { examId: string; classId?: string }) {
  const tasks = useLive(() => table('tasks').filter((t) => t.examId === examId).toArray(), [examId]) || [];
  const [draft, setDraft] = useState('');
  const [due, setDue] = useState('');
  return (
    <div style={{ marginTop: 22 }}>
      <h4 style={{ marginBottom: 8 }}>Preparation tasks</h4>
      <p class="xs muted" style={{ marginBottom: 8 }}>These are regular tasks linked to this exam, so they also appear in Tasks and on your calendar.</p>
      <div class="list">{tasks.sort(sortTasks).map((t) => (
        <label class={'row' + (t.status === 'done' ? ' done' : '')} style={{ cursor: 'pointer' }}>
          <input type="checkbox" class="tick" checked={t.status === 'done'} onChange={(e) => setTaskDone(t, (e.target as HTMLInputElement).checked)} />
          <span class="row__main"><span class="row__title">{t.title}</span>{t.due && <span class="row__meta">{fmtShort(t.due)}</span>}</span>
        </label>
      ))}</div>
      <div class="hstack" style={{ flexWrap: 'nowrap', marginTop: 8 }}>
        <input class="input" placeholder="Add a preparation task" aria-label="New preparation task" value={draft} onInput={(e) => setDraft((e.target as HTMLInputElement).value)}
          onKeyDown={async (e) => { if (e.key === 'Enter' && draft.trim()) { e.preventDefault(); await save('tasks', { title: draft.trim(), status: 'open', priority: 'medium', examId, classId: classId || null, due: due || null, tags: [], subtasks: [] }); setDraft(''); } }} />
        <input class="input" type="date" aria-label="Due date" style={{ width: 160 }} value={due} onInput={(e) => setDue((e.target as HTMLInputElement).value)} />
        <Button size="sm" icon="plus" iconOnly label="Add task" onClick={async () => { if (!draft.trim()) return; await save('tasks', { title: draft.trim(), status: 'open', priority: 'medium', examId, classId: classId || null, due: due || null, tags: [], subtasks: [] }); setDraft(''); }} />
      </div>
    </div>
  );
}

/* ───────── Terms (academic years + grading periods) ───────── */
const yearFields: Field[] = [
  { key: 'name', label: 'Academic year name', type: 'text', required: true, placeholder: 'e.g. 2026–2027, Grade 11, Year 2' },
  { key: 'start', label: 'Starts', type: 'date' },
  { key: 'end', label: 'Ends', type: 'date', validate: (v, a) => (v && a.start && v < a.start ? 'End is before start.' : null) },
  { key: 'notes', label: 'Notes', type: 'textarea' },
];
const termFields: Field[] = [
  { key: 'name', label: 'Term name', type: 'text', required: true, placeholder: 'e.g. Fall semester, Q1, Trimester 2' },
  { key: 'yearId', label: 'Academic year', type: 'ref', refTable: 'years', refLabel: 'name', required: true },
  { key: 'type', label: 'Type', type: 'select', required: true, options: [{ value: 'semester', label: 'Semester' }, { value: 'quarter', label: 'Quarter' }, { value: 'trimester', label: 'Trimester' }, { value: 'custom', label: 'Custom grading period' }] },
  { key: 'start', label: 'Starts', type: 'date' },
  { key: 'end', label: 'Ends', type: 'date', validate: (v, a) => (v && a.start && v < a.start ? 'End is before start.' : null) },
];

function Terms() {
  const [year, setYear] = useState<Partial<Row> | null>(null);
  const [term, setTerm] = useState<Partial<Row> | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const years = useLive(() => table('years').toArray(), []) || [];
  const terms = useLive(() => table('terms').toArray(), []) || [];
  const list = years.filter((y) => showArchived || !y.archived).sort((a, b) => (b.start || '').localeCompare(a.start || ''));
  return (
    <div>
      <div class="toolbar">
        <label class="check small"><input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived((e.target as HTMLInputElement).checked)} />Show archived years</label>
        <span class="grow" />
        <Button icon="plus" onClick={() => setTerm({ type: 'semester', yearId: list[0]?.id })} disabled={!years.length}>Add term</Button>
        <Button variant="primary" icon="plus" onClick={() => setYear({})}>Add academic year</Button>
      </div>
      {!list.length ? <Card><Empty icon="academic" title="No academic years yet" text="Create years and divide them into semesters, quarters, trimesters or your own grading periods. Old years can be archived without losing anything." action={<Button variant="primary" onClick={() => setYear({})}>Add academic year</Button>} /></Card> : (
        <div class="stack">{list.map((y) => (
          <Card title={<h3 class="card__title">{y.name}{y.archived && <span class="chip" style={{ marginLeft: 8 }}>Archived</span>}</h3>} actions={<>
            <span class="small muted">{y.start ? fmtShort(y.start) : ''}{y.end ? ' – ' + fmtShort(y.end) : ''}</span>
            <Menu items={[
              { label: 'Edit year', icon: 'edit', run: () => setYear(y) },
              { label: 'Add term', icon: 'plus', run: () => setTerm({ yearId: y.id, type: 'semester' }) },
              { label: y.archived ? 'Unarchive' : 'Archive year', icon: 'archive', run: () => save('years', { id: y.id, archived: !y.archived }) },
            ]} />
          </>}>
            {!terms.filter((t) => t.yearId === y.id).length ? <p class="small muted">No terms in this year yet.</p> : (
              <div class="list">{terms.filter((t) => t.yearId === y.id).sort((a, b) => (a.start || '').localeCompare(b.start || '')).map((t) => (
                <div class="row row--click" onClick={() => setTerm(t)}><span class="chip chip--outline">{t.type}</span><div class="row__main"><div class="row__title">{t.name}</div></div><span class="small muted">{t.start ? fmtShort(t.start) : ''}{t.end ? ' – ' + fmtShort(t.end) : ''}</span></div>
              ))}</div>
            )}
          </Card>
        ))}</div>
      )}
      {year && <RecordDrawer tableName="years" title={year.id ? 'Edit academic year' : 'Add academic year'} fields={yearFields} initial={year} onClose={() => setYear(null)} />}
      {term && <RecordDrawer tableName="terms" title={term.id ? 'Edit term' : 'Add term'} fields={termFields} initial={term} onClose={() => setTerm(null)} />}
    </div>
  );
}
