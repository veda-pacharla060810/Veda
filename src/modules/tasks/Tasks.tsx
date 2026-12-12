import { useEffect, useMemo, useState } from 'preact/hooks';
import { table, save, kvGet, kvSet, type Row } from '../../data/db';
import { useLive } from '../../lib/hooks';
import { useRoute, navigate, setQuery } from '../../lib/router';
import { Button, Card, Empty, PageHead, SearchInput, Tabs, Menu, Modal, toast, confirmDialog } from '../../components/ui';
import { RecordDrawer, type Field } from '../../components/Form';
import { CategoryManager, useCategories } from '../../components/Categories';
import { PRIORITIES, sortTasks, setTaskDone, taskBucket } from './logic';
import { fmtShort, relDay, fmtTime, fmtDate } from '../../domain/format';
import { describeRepeat } from '../../domain/recurrence';
import { todayKey } from '../../domain/dates';
import { isEnabled, moduleName } from '../../app/registry';
import { Projects } from './Projects';
import { LinkedMaterials } from '../academic/Materials';

type ViewId = 'all' | 'today' | 'upcoming' | 'overdue' | 'completed' | 'category' | 'projects' | string;
interface SavedView { id: string; name: string; priority?: string; categoryId?: string; tag?: string; projectId?: string; includeDone?: boolean }

export function taskFields(cats: { value: string; label: string }[]): Field[] {
  return [
    { key: 'title', label: 'Title', type: 'text', required: true, span: 2 },
    { key: 'priority', label: 'Priority', type: 'select', options: PRIORITIES },
    { key: 'categoryId', label: 'Category', type: 'select', options: cats },
    { key: 'due', label: 'Due date', type: 'date' },
    { key: 'dueTime', label: 'Due time', type: 'time', show: (v) => !!v.due },
    { key: 'start', label: 'Start date (optional)', type: 'date', validate: (v, all) => (v && all.due && v > all.due ? 'Start date is after the due date.' : null) },
    { key: 'repeat', label: 'Repeat', type: 'repeat', show: (v) => !!v.due, hint: 'When you complete a repeating task, it moves to the next date and the finished one is kept in history.' },
    { key: 'tags', label: 'Tags', type: 'tags' },
    { key: 'subtasks', label: 'Subtasks', type: 'lines', placeholder: 'Add a subtask and press Enter' },
    { key: 'notes', label: 'Notes', type: 'textarea' },
    { key: 'projectId', label: 'Project', type: 'ref', refTable: 'projects', refLabel: 'title', show: () => isEnabled('tasks') },
    { key: 'goalId', label: 'Goal', type: 'ref', refTable: 'goals', refLabel: 'title', show: () => isEnabled('goals') },
    { key: 'classId', label: 'Class', type: 'ref', refTable: 'classes', refLabel: 'name', show: () => isEnabled('academic') },
    { key: 'examId', label: 'Exam (preparation task)', type: 'ref', refTable: 'exams', refLabel: 'title', show: () => isEnabled('academic') },
    { key: 'eventId', label: 'Event', type: 'ref', refTable: 'events', refLabel: 'title', show: () => isEnabled('calendar') },
    { key: 'orgId', label: 'Organization', type: 'ref', refTable: 'orgs', refLabel: 'name', show: () => isEnabled('org') },
  ];
}

export function TaskDrawer({ task, onClose }: { task: Partial<Row>; onClose: () => void }) {
  const cats = useCategories('tasks').map((c) => ({ value: c.id, label: c.name }));
  return (
    <RecordDrawer tableName="tasks" title={task.id ? 'Edit task' : 'New task'} fields={taskFields(cats)} initial={{ status: 'open', priority: 'none', tags: [], subtasks: [], ...task }} onClose={onClose}
      extraFoot={task.id && task.status === 'done' ? <Button size="sm" onClick={async () => { await setTaskDone(task as Row, false); toast('Task reopened'); onClose(); }}>Reopen</Button> : null}>
      {(v) => task.id && isEnabled('academic') ? <LinkedMaterials type="tasks" id={task.id} classId={v.classId} /> : null}
    </RecordDrawer>
  );
}

export default function Tasks() {
  const r = useRoute();
  const sub = r.parts[1];
  const [view, setView] = useState<ViewId>(sub === 'projects' ? 'projects' : r.query.view || 'all');
  const [q, setQ] = useState('');
  const [pri, setPri] = useState('');
  const [tag, setTag] = useState('');
  const [editing, setEditing] = useState<Partial<Row> | null>(null);
  const [cats, setCats] = useState(false);
  const [savingView, setSavingView] = useState(false);
  const categories = useCategories('tasks');
  const tasks = useLive(() => table('tasks').toArray(), []) || [];
  const savedViews = useLive(() => kvGet<SavedView[]>('taskViews', []), []) || [];

  useEffect(() => { if (sub === 'projects') setView('projects'); else if (r.query.view) setView(r.query.view); else if (!r.query.open && !r.query.new) setView('all'); }, [sub, r.query.view]);
  useEffect(() => {
    if (r.query.new && view !== 'projects') { setEditing({ due: view === 'today' ? todayKey() : undefined }); setQuery({ new: undefined }); }
    if (r.query.open && sub !== 'projects') table('tasks').get(r.query.open).then((t) => { if (t) setEditing(t); setQuery({ open: undefined }); });
  }, [r.query.new, r.query.open]);

  const today = todayKey();
  const custom = savedViews.find((v) => v.id === view);
  const allTags = useMemo(() => [...new Set(tasks.flatMap((t) => t.tags || []))].sort(), [tasks]);
  const filtered = tasks.filter((t) => {
    const b = taskBucket(t, today);
    if (custom) {
      if (!custom.includeDone && b === 'done') return false;
      if (custom.priority && t.priority !== custom.priority) return false;
      if (custom.categoryId && t.categoryId !== custom.categoryId) return false;
      if (custom.tag && !(t.tags || []).includes(custom.tag)) return false;
      if (custom.projectId && t.projectId !== custom.projectId) return false;
    } else if (view === 'completed') { if (b !== 'done') return false; }
    else if (b === 'done') return false;
    else if (view === 'today' && !(b === 'today' || b === 'overdue' || (t.start && t.start <= today))) return false;
    else if (view === 'upcoming' && b !== 'upcoming') return false;
    else if (view === 'overdue' && b !== 'overdue') return false;
    if (pri && t.priority !== pri) return false;
    if (tag && !(t.tags || []).includes(tag)) return false;
    if (q) { const n = q.toLowerCase(); if (![t.title, t.notes, ...(t.tags || [])].some((s) => s && String(s).toLowerCase().includes(n))) return false; }
    return true;
  });
  const sorted = view === 'completed' ? filtered.sort((a, b) => (b.completedAt || '').localeCompare(a.completedAt || '')) : filtered.sort(sortTasks);

  const tabs = [
    { id: 'all', label: 'All' }, { id: 'today', label: 'Today' }, { id: 'upcoming', label: 'Upcoming' }, { id: 'overdue', label: 'Overdue' },
    { id: 'completed', label: 'Completed' }, { id: 'category', label: 'By category' }, { id: 'projects', label: 'Projects' },
    ...savedViews.map((v) => ({ id: v.id, label: v.name })),
  ];
  const pick = (v: string) => { setView(v); navigate(v === 'projects' ? 'tasks/projects' : 'tasks', v === 'projects' || v === 'all' ? undefined : { view: v }); };

  return (
    <div>
      <PageHead title={moduleName('tasks')} sub={`${tasks.filter((t) => t.status !== 'done').length} open · ${tasks.filter((t) => taskBucket(t, today) === 'overdue').length} overdue`}>
        <Button icon="settings" onClick={() => setCats(true)}>Categories</Button>
        {view !== 'projects' && <Button variant="primary" icon="plus" onClick={() => setEditing({ due: view === 'today' ? today : undefined })}>New task</Button>}
      </PageHead>
      <Tabs tabs={tabs} value={view} onChange={pick} label="Task views" />
      {view === 'projects' ? <Projects /> : (
        <>
          <div class="toolbar">
            <SearchInput value={q} onInput={setQ} placeholder="Search tasks" />
            <select class="select" style={{ width: 'auto' }} aria-label="Filter by priority" value={pri} onChange={(e) => setPri((e.target as HTMLSelectElement).value)}>
              <option value="">Any priority</option>{PRIORITIES.map((p) => <option value={p.value}>{p.label}</option>)}
            </select>
            {!!allTags.length && <select class="select" style={{ width: 'auto' }} aria-label="Filter by tag" value={tag} onChange={(e) => setTag((e.target as HTMLSelectElement).value)}>
              <option value="">Any tag</option>{allTags.map((t) => <option value={t}>{t}</option>)}
            </select>}
            <span class="grow" />
            {custom ? <Button size="sm" variant="danger" onClick={async () => { if (await confirmDialog({ title: `Delete view “${custom.name}”?`, confirm: 'Delete', danger: true })) { await kvSet('taskViews', savedViews.filter((v) => v.id !== custom.id)); pick('all'); } }}>Delete view</Button>
              : <Button size="sm" icon="plus" onClick={() => setSavingView(true)}>Save a view</Button>}
          </div>
          {view === 'category' ? <ByCategory tasks={sorted} categories={categories} onOpen={setEditing} /> : (
            <Card variant="plain">
              {!sorted.length ? (
                <Empty icon="tasks" title={view === 'completed' ? 'No completed tasks yet' : q || pri || tag ? 'No tasks match these filters' : 'Nothing here'}
                  text={view === 'completed' ? 'Finished tasks are kept here, so you can look back or reopen them.' : 'Add a task, or switch views.'}
                  action={view !== 'completed' && <Button variant="primary" onClick={() => setEditing({})}>New task</Button>} />
              ) : <TaskList tasks={sorted} categories={categories} onOpen={setEditing} />}
            </Card>
          )}
        </>
      )}
      {editing && <TaskDrawer task={editing} onClose={() => setEditing(null)} />}
      {cats && <CategoryManager scope="tasks" title="Task categories" onClose={() => setCats(false)} usage={(id) => table('tasks').filter((t) => t.categoryId === id).count()} />}
      {savingView && <SaveView categories={categories} tags={allTags} onClose={() => setSavingView(false)} onSave={async (v) => { await kvSet('taskViews', [...savedViews, v]); setSavingView(false); pick(v.id); }} />}
    </div>
  );
}

export function TaskList({ tasks, categories, onOpen }: { tasks: Row[]; categories: Row[]; onOpen: (t: Row) => void }) {
  const today = todayKey();
  return (
    <div class="list">
      {tasks.map((t) => {
        const cat = categories.find((c) => c.id === t.categoryId);
        const subs = t.subtasks || [];
        return (
          <div class={'row' + (t.status === 'done' ? ' done' : '')}>
            <input type="checkbox" class="tick" checked={t.status === 'done'} aria-label={t.status === 'done' ? `Reopen ${t.title}` : `Complete ${t.title}`}
              onChange={async (e) => { const d = (e.target as HTMLInputElement).checked; await setTaskDone(t, d); if (d) toast(t.repeat ? 'Done — moved to the next date' : 'Task completed', { action: t.repeat ? undefined : { label: 'Undo', run: () => setTaskDone({ ...t }, false) } }); }} />
            <div class="row__main" style={{ cursor: 'pointer' }} onClick={() => onOpen(t)}>
              <div class="row__title">{t.title}</div>
              <div class="row__meta">
                {t.priority && t.priority !== 'none' && <span class="hstack" style={{ gap: 5 }}><span class={`pri pri--${t.priority}`} />{t.priority}</span>}
                {t.due && <span class={t.status !== 'done' && t.due < today ? 'badge-high' : ''}>{t.status === 'done' ? `due ${fmtShort(t.due)}` : relDay(t.due)}{t.dueTime ? ' · ' + fmtTime(t.dueTime) : ''}</span>}
                {t.repeat && <span title={describeRepeat(t.repeat)}>↻ repeats</span>}
                {cat && <span class="hstack" style={{ gap: 5 }}><span class="dot" style={{ background: cat.color }} />{cat.name}</span>}
                {!!subs.length && <span>{subs.filter((s: any) => s.done).length}/{subs.length} subtasks</span>}
                {(t.tags || []).map((g: string) => <span class="chip chip--outline">{g}</span>)}
                {t.status === 'done' && t.completedAt && <span>completed {fmtDate(t.completedAt.slice(0, 10))}</span>}
              </div>
            </div>
            <Menu items={[
              { label: 'Edit', icon: 'edit', run: () => onOpen(t) },
              t.status !== 'done' && { label: 'Due today', icon: 'calendar', run: () => save('tasks', { id: t.id, due: today }) },
              t.status !== 'done' && { label: 'Duplicate', icon: 'copy', run: () => save('tasks', { ...t, id: undefined, title: t.title + ' (copy)' }) },
              { label: 'Delete', icon: 'trash', danger: true, run: async () => { if (await confirmDialog({ title: `Delete “${t.title}”?`, confirm: 'Delete', danger: true })) { const { remove } = await import('../../data/db'); await remove('tasks', t.id); } } },
            ]} />
          </div>
        );
      })}
    </div>
  );
}

function ByCategory({ tasks, categories, onOpen }: { tasks: Row[]; categories: Row[]; onOpen: (t: Row) => void }) {
  const groups = [...categories.map((c) => ({ c, items: tasks.filter((t) => t.categoryId === c.id) })), { c: { id: '', name: 'No category', color: 'var(--line)' } as unknown as Row, items: tasks.filter((t) => !t.categoryId || !categories.some((c) => c.id === t.categoryId)) }].filter((g) => g.items.length);
  if (!groups.length) return <Card><Empty icon="tasks" title="No open tasks" /></Card>;
  return <div class="stack">{groups.map((g) => <Card variant="plain" title={<h3 class="card__title hstack"><span class="dot" style={{ background: g.c.color }} />{g.c.name} <span class="muted small">{g.items.length}</span></h3>}><TaskList tasks={g.items} categories={categories} onOpen={onOpen} /></Card>)}</div>;
}

function SaveView({ categories, tags, onClose, onSave }: { categories: Row[]; tags: string[]; onClose: () => void; onSave: (v: SavedView) => void }) {
  const [v, setV] = useState<SavedView>({ id: 'v-' + Date.now(), name: '' });
  const projects = useLive(() => table('projects').toArray(), []) || [];
  return (
    <Modal title="Save a custom view" onClose={onClose} actions={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!v.name.trim()} onClick={() => onSave({ ...v, name: v.name.trim() })}>Save view</Button></>}>
      <div class="form-grid">
        <div class="field span-2"><label for="sv-name">View name</label><input id="sv-name" class="input" value={v.name} onInput={(e) => setV({ ...v, name: (e.target as HTMLInputElement).value })} /></div>
        <div class="field"><label for="sv-pri">Priority</label><select id="sv-pri" class="select" value={v.priority || ''} onChange={(e) => setV({ ...v, priority: (e.target as HTMLSelectElement).value || undefined })}><option value="">Any</option>{PRIORITIES.map((p) => <option value={p.value}>{p.label}</option>)}</select></div>
        <div class="field"><label for="sv-cat">Category</label><select id="sv-cat" class="select" value={v.categoryId || ''} onChange={(e) => setV({ ...v, categoryId: (e.target as HTMLSelectElement).value || undefined })}><option value="">Any</option>{categories.map((c) => <option value={c.id}>{c.name}</option>)}</select></div>
        <div class="field"><label for="sv-tag">Tag</label><select id="sv-tag" class="select" value={v.tag || ''} onChange={(e) => setV({ ...v, tag: (e.target as HTMLSelectElement).value || undefined })}><option value="">Any</option>{tags.map((t) => <option value={t}>{t}</option>)}</select></div>
        <div class="field"><label for="sv-proj">Project</label><select id="sv-proj" class="select" value={v.projectId || ''} onChange={(e) => setV({ ...v, projectId: (e.target as HTMLSelectElement).value || undefined })}><option value="">Any</option>{projects.map((p) => <option value={p.id}>{p.title}</option>)}</select></div>
        <label class="check span-2"><input type="checkbox" checked={!!v.includeDone} onChange={(e) => setV({ ...v, includeDone: (e.target as HTMLInputElement).checked })} />Include completed tasks</label>
      </div>
    </Modal>
  );
}
