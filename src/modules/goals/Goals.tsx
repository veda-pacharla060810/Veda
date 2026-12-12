import { useEffect, useState } from 'preact/hooks';
import { table, save, type Row } from '../../data/db';
import { useLive } from '../../lib/hooks';
import { useRoute, setQuery } from '../../lib/router';
import { Button, Card, Empty, PageHead, SearchInput, Tabs, Menu, confirmDialog, toast } from '../../components/ui';
import { RecordDrawer, type Field } from '../../components/Form';
import { CategoryManager, useCategories } from '../../components/Categories';
import { FileImage } from '../../components/Files';
import { MilestonesEditor } from '../tasks/Projects';
import { goalProgress } from './progress';
import { fmtShort, countdown } from '../../domain/format';
import { todayKey } from '../../domain/dates';
import { moduleName } from '../../app/registry';

export const HORIZONS = [
  { value: 'short', label: 'Short-term' }, { value: 'long', label: 'Long-term' }, { value: 'monthly', label: 'Monthly' },
  { value: 'yearly', label: 'Yearly' }, { value: 'lifetime', label: 'Lifetime' },
];

function goalFields(cats: { value: string; label: string }[]): Field[] {
  return [
    { key: 'title', label: 'Goal', type: 'text', required: true, span: 2 },
    { key: 'horizon', label: 'Time horizon', type: 'select', options: HORIZONS, required: true },
    { key: 'categoryId', label: 'Category', type: 'select', options: cats },
    { key: 'start', label: 'Start date', type: 'date' },
    { key: 'target', label: 'Target date', type: 'date', validate: (v, a) => (v && a.start && v < a.start ? 'Target date is before the start date.' : null) },
    { key: 'description', label: 'Description', type: 'textarea' },
    { key: 'progressType', label: 'How to track progress', type: 'select', required: true, options: [
      { value: 'status', label: 'Status only (no numbers)' }, { value: 'percent', label: 'Percentage' }, { value: 'count', label: 'Count towards a target' }, { value: 'milestones', label: 'Milestones completed' },
    ] },
    { key: 'status', label: 'Status', type: 'select', required: true, options: [{ value: 'todo', label: 'Not started' }, { value: 'active', label: 'In progress' }, { value: 'done', label: 'Completed' }] },
    { key: 'percent', label: 'Progress (%)', type: 'number', min: 0, max: 100, show: (v) => v.progressType === 'percent' },
    { key: 'current', label: 'Current', type: 'number', min: 0, show: (v) => v.progressType === 'count' },
    { key: 'targetCount', label: 'Target', type: 'number', min: 0, show: (v) => v.progressType === 'count' },
    { key: 'unit', label: 'Unit (e.g. books, km)', type: 'text', show: (v) => v.progressType === 'count' },
    { key: 'milestones', label: 'Milestones', type: 'custom', render: (v, set) => <MilestonesEditor value={v} onChange={set} /> },
    { key: 'imageId', label: 'Image (optional)', type: 'image' },
    { key: 'notes', label: 'Notes', type: 'textarea' },
  ];
}

export default function Goals() {
  const r = useRoute();
  const [tab, setTab] = useState('all');
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState<Partial<Row> | null>(null);
  const [cats, setCats] = useState(false);
  const categories = useCategories('goals');
  const goals = useLive(() => table('goals').toArray(), []) || [];
  const tasks = useLive(() => table('tasks').filter((t) => !!t.goalId).toArray(), []) || [];
  useEffect(() => {
    if (r.query.new) { setEditing({}); setQuery({ new: undefined }); }
    if (r.query.open) table('goals').get(r.query.open).then((g) => { if (g) setEditing(g); setQuery({ open: undefined }); });
  }, [r.query.new, r.query.open]);

  const list = goals
    .filter((g) => (tab === 'archived' ? g.archived : !g.archived))
    .filter((g) => tab === 'all' || tab === 'archived' || g.horizon === tab)
    .filter((g) => !q || [g.title, g.description, g.notes].some((s) => s?.toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => (a.status === 'done' ? 1 : 0) - (b.status === 'done' ? 1 : 0) || (a.target || '9999').localeCompare(b.target || '9999'));

  const quickUpdate = (g: Row, patch: Partial<Row>) => save('goals', { id: g.id, ...patch });
  return (
    <div>
      <PageHead title={moduleName('goals')} sub={`${goals.filter((g) => !g.archived && g.status !== 'done').length} active · ${goals.filter((g) => g.status === 'done').length} completed`}>
        <Button icon="settings" onClick={() => setCats(true)}>Categories</Button>
        <Button variant="primary" icon="plus" onClick={() => setEditing({ horizon: tab !== 'all' && tab !== 'archived' ? tab : 'short' })}>New goal</Button>
      </PageHead>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'all', label: 'All' }, ...HORIZONS.map((h) => ({ id: h.value, label: h.label })), { id: 'archived', label: 'Archived' }]} label="Goal horizons" />
      <div class="toolbar"><SearchInput value={q} onInput={setQ} placeholder="Search goals" /></div>
      {!list.length ? <Card><Empty icon="goals" title={tab === 'archived' ? 'No archived goals' : 'No goals here yet'} text={tab === 'archived' ? 'Archived goals keep their full history.' : 'Goals are yours to define — VEDA never suggests them.'} action={tab !== 'archived' && <Button variant="primary" onClick={() => setEditing({ horizon: tab !== 'all' ? tab : 'short' })}>New goal</Button>} /></Card> : (
        <div class="grid-auto" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))' }}>
          {list.map((g) => {
            const pr = goalProgress(g);
            const cat = categories.find((c) => c.id === g.categoryId);
            const linked = tasks.filter((t) => t.goalId === g.id);
            return (
              <Card class="clickable" onClick={() => setEditing(g)} style={{ padding: 0, overflow: 'hidden' }}>
                {g.imageId && <FileImage id={g.imageId} style={{ width: '100%', height: 130, objectFit: 'cover' }} />}
                <div style={{ padding: 'var(--pad)' }}>
                  <div class="spread" style={{ alignItems: 'flex-start' }}>
                    <div class="grow">
                      <div class="xs muted" style={{ textTransform: 'uppercase', letterSpacing: '.06em', fontWeight: 650 }}>{HORIZONS.find((h) => h.value === g.horizon)?.label}{cat ? ` · ${cat.name}` : ''}</div>
                      <h3 class="card__title" style={{ marginTop: 4 }}>{g.title}</h3>
                    </div>
                    <Menu items={[
                      { label: 'Edit', icon: 'edit', run: () => setEditing(g) },
                      g.status !== 'done' && { label: 'Mark completed', icon: 'check', run: () => quickUpdate(g, { status: 'done', completedAt: todayKey() }) },
                      { label: g.archived ? 'Unarchive' : 'Archive', icon: 'archive', run: () => { quickUpdate(g, { archived: !g.archived }); toast(g.archived ? 'Goal restored' : 'Goal archived — its history is kept'); } },
                    ]} />
                  </div>
                  <div onClick={(e) => e.stopPropagation()} style={{ marginTop: 12 }}>
                    {g.progressType === 'percent' && <input type="range" min={0} max={100} step={5} value={g.percent || 0} aria-label="Progress percent" style={{ width: '100%', accentColor: 'var(--accent-strong)' }} onChange={(e) => quickUpdate(g, { percent: Number((e.target as HTMLInputElement).value) })} />}
                    {g.progressType === 'count' && <div class="hstack"><Button size="sm" iconOnly icon="x" label="Decrease" onClick={() => quickUpdate(g, { current: Math.max(0, (g.current || 0) - 1) })} style={{ transform: 'rotate(45deg)' }} /><span class="num">{pr.text}</span><Button size="sm" iconOnly icon="plus" label="Increase" onClick={() => quickUpdate(g, { current: (g.current || 0) + 1 })} /></div>}
                    {g.progressType === 'milestones' && (g.milestones || []).slice(0, 4).map((m: any) => (
                      <label class="check small" style={{ display: 'flex', margin: '4px 0' }}><input type="checkbox" checked={!!m.done} onChange={(e) => quickUpdate(g, { milestones: g.milestones.map((x: any) => (x.id === m.id ? { ...x, done: (e.target as HTMLInputElement).checked } : x)) })} />{m.title || 'Milestone'}</label>
                    ))}
                  </div>
                  {pr.percent != null && <div class="bar" style={{ marginTop: 10 }}><i style={{ width: pr.percent + '%' }} /></div>}
                  <div class="row__meta" style={{ marginTop: 8 }}>
                    <span>{pr.text}</span>
                    {g.status === 'done' ? <span class="badge-low">Completed</span> : g.target && <span>Target {fmtShort(g.target)} · {countdown(g.target)}</span>}
                    {!!linked.length && <span>{linked.filter((t) => t.status === 'done').length}/{linked.length} linked tasks</span>}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
      {editing && <RecordDrawer tableName="goals" title={editing.id ? 'Edit goal' : 'New goal'} fields={goalFields(categories.map((c) => ({ value: c.id, label: c.name })))} wide
        initial={{ horizon: 'short', progressType: 'status', status: 'active', milestones: [], ...editing }} onClose={() => setEditing(null)}
        extraFoot={editing.id ? <Button size="sm" icon="archive" onClick={async () => { await save('goals', { id: editing.id, archived: !editing.archived }); setEditing(null); }}>{editing.archived ? 'Unarchive' : 'Archive'}</Button> : null} />}
      {cats && <CategoryManager scope="goals" title="Goal categories" onClose={() => setCats(false)} usage={(id) => table('goals').filter((g) => g.categoryId === id).count()} />}
    </div>
  );
}
