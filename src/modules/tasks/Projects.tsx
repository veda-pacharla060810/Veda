import { useEffect, useState } from 'preact/hooks';
import { table, uid, type Row } from '../../data/db';
import { useLive } from '../../lib/hooks';
import { useRoute, setQuery } from '../../lib/router';
import { Button, Card, Empty, SearchInput, Seg } from '../../components/ui';
import { RecordDrawer, type Field } from '../../components/Form';
import { fmtShort, relDay, countdown } from '../../domain/format';
import { todayKey } from '../../domain/dates';
import { isEnabled } from '../../app/registry';

export const PROJECT_STATUS = [
  { value: 'planning', label: 'Planning' }, { value: 'active', label: 'Active' }, { value: 'on-hold', label: 'On hold' }, { value: 'done', label: 'Done' },
];

export function MilestonesEditor({ value, onChange }: { value: any[]; onChange: (v: any[]) => void }) {
  const list = value || [];
  const upd = (i: number, p: any) => onChange(list.map((m, j) => (j === i ? { ...m, ...p } : m)));
  return (
    <div class="stack-sm">
      {list.map((m, i) => (
        <div class="hstack" style={{ flexWrap: 'nowrap' }}>
          <input type="checkbox" class="tick" aria-label="Milestone reached" checked={!!m.done} onChange={(e) => upd(i, { done: (e.target as HTMLInputElement).checked })} />
          <input class="input grow" aria-label="Milestone" value={m.title} placeholder="Milestone" onInput={(e) => upd(i, { title: (e.target as HTMLInputElement).value })} />
          <input class="input" type="date" aria-label="Milestone date" style={{ width: 160 }} value={m.date || ''} onInput={(e) => upd(i, { date: (e.target as HTMLInputElement).value })} />
          <Button size="sm" variant="quiet" iconOnly icon="x" label="Remove milestone" onClick={() => onChange(list.filter((_, j) => j !== i))} />
        </div>
      ))}
      <div><Button size="sm" icon="plus" onClick={() => onChange([...list, { id: uid(), title: '', date: '', done: false }])}>Add milestone</Button></div>
    </div>
  );
}

export function projectFields(orgId?: string): Field[] {
  return [
    { key: 'title', label: 'Project name', type: 'text', required: true, span: 2 },
    { key: 'status', label: 'Status', type: 'select', options: PROJECT_STATUS, required: true },
    { key: 'deadline', label: 'Deadline', type: 'date' },
    { key: 'start', label: 'Start date', type: 'date' },
    { key: 'color', label: 'Colour', type: 'color' },
    { key: 'description', label: 'Description', type: 'textarea' },
    { key: 'memberIds', label: 'Team assignments', type: 'refs', refTable: 'members', refLabel: 'name', refFilter: (m) => m.orgId === orgId, show: () => !!orgId },
    { key: 'milestones', label: 'Milestones', type: 'custom', render: (v, set) => <MilestonesEditor value={v} onChange={set} /> },
    { key: 'progressMode', label: 'Progress', type: 'select', options: [{ value: 'milestones', label: 'From milestones' }, { value: 'manual', label: 'Set manually' }], required: true },
    { key: 'progress', label: 'Progress (%)', type: 'number', min: 0, max: 100, show: (v) => v.progressMode === 'manual' },
    { key: 'notes', label: 'Notes', type: 'textarea' },
  ];
}

export function projectPercent(p: Row): number | null {
  if (p.progressMode === 'manual') return p.progress ?? null;
  const ms = p.milestones || [];
  return ms.length ? (ms.filter((m: any) => m.done).length / ms.length) * 100 : null;
}

export function Projects({ orgId }: { orgId?: string }) {
  const r = useRoute();
  const [editing, setEditing] = useState<Partial<Row> | null>(null);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<'open' | 'done' | 'all'>('open');
  const projects = useLive(() => table('projects').toArray(), []) || [];
  const tasks = useLive(() => table('tasks').toArray(), []) || [];
  const members = useLive(() => table('members').toArray(), []) || [];
  useEffect(() => {
    if (r.query.new) { setEditing({}); setQuery({ new: undefined }); }
    if (r.query.open) table('projects').get(r.query.open).then((p) => { if (p) setEditing(p); setQuery({ open: undefined }); });
  }, [r.query.new, r.query.open]);
  const mine = projects.filter((p) => (orgId ? p.orgId === orgId : !p.orgId || !isEnabled('org')))
    .filter((p) => status === 'all' || (status === 'done' ? p.status === 'done' : p.status !== 'done'))
    .filter((p) => !q || [p.title, p.description].some((s) => s?.toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => (a.deadline || '9999').localeCompare(b.deadline || '9999'));
  return (
    <div>
      <div class="toolbar">
        <SearchInput value={q} onInput={setQ} placeholder="Search projects" />
        <Seg value={status} onChange={setStatus} options={[{ id: 'open', label: 'Open' }, { id: 'done', label: 'Done' }, { id: 'all', label: 'All' }]} label="Project status" />
        <span class="grow" />
        <Button variant="primary" icon="plus" onClick={() => setEditing({})}>New project</Button>
      </div>
      {!mine.length ? <Card><Empty icon="flag" title="No projects here yet" text="Projects hold milestones, deadlines and linked tasks." action={<Button variant="primary" onClick={() => setEditing({})}>New project</Button>} /></Card> : (
        <div class="grid-auto" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))' }}>
          {mine.map((p) => {
            const pct = projectPercent(p);
            const linked = tasks.filter((t) => t.projectId === p.id);
            const next = (p.milestones || []).filter((m: any) => !m.done && m.date).sort((a: any, b: any) => a.date.localeCompare(b.date))[0];
            return (
              <Card class="clickable" onClick={() => setEditing(p)} style={{ borderTop: `3px solid ${p.color || 'var(--accent)'}` }}>
                <div class="spread"><h3 class="card__title">{p.title}</h3><span class={`status status--${p.status}`}>{PROJECT_STATUS.find((s) => s.value === p.status)?.label}</span></div>
                {p.description && <p class="small muted" style={{ marginTop: 6 }}>{p.description.slice(0, 140)}</p>}
                {pct != null && <div style={{ margin: '12px 0 4px' }}><div class="bar"><i style={{ width: pct + '%' }} /></div><div class="xs muted" style={{ marginTop: 4 }}>{Math.round(pct)}% complete</div></div>}
                <div class="row__meta" style={{ marginTop: 8 }}>
                  {p.deadline && <span class={p.deadline < todayKey() && p.status !== 'done' ? 'badge-high' : ''}>Deadline {fmtShort(p.deadline)} · {p.status === 'done' ? 'done' : countdown(p.deadline)}</span>}
                  {next && <span>Next: {next.title} ({relDay(next.date)})</span>}
                  {!!linked.length && <span>{linked.filter((t) => t.status === 'done').length}/{linked.length} tasks</span>}
                  {orgId && !!(p.memberIds || []).length && <span>{(p.memberIds || []).map((id: string) => members.find((m) => m.id === id)?.name).filter(Boolean).join(', ')}</span>}
                </div>
              </Card>
            );
          })}
        </div>
      )}
      {editing && (
        <RecordDrawer tableName="projects" title={editing.id ? 'Edit project' : 'New project'} fields={projectFields(orgId)} wide
          initial={{ status: 'active', progressMode: 'milestones', milestones: [], memberIds: [], orgId: orgId || null, ...editing }} onClose={() => setEditing(null)}>
          {() => editing.id ? <LinkedTasks projectId={editing.id} /> : null}
        </RecordDrawer>
      )}
    </div>
  );
}

function LinkedTasks({ projectId }: { projectId: string }) {
  const tasks = useLive(() => table('tasks').where('projectId').equals(projectId).toArray(), [projectId]) || [];
  return (
    <div style={{ marginTop: 22 }}>
      <h4 style={{ marginBottom: 8 }}>Linked tasks</h4>
      {!tasks.length ? <p class="small muted">No tasks are linked to this project. Choose this project in a task's “Project” field to link it.</p> :
        <div class="list">{tasks.map((t) => <div class={'row' + (t.status === 'done' ? ' done' : '')}><span class="row__title">{t.title}</span>{t.due && <span class="xs muted">{fmtShort(t.due)}</span>}</div>)}</div>}
    </div>
  );
}
