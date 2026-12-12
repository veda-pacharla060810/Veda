import { useEffect, useMemo, useState } from 'preact/hooks';
import { table, save, remove, type Row } from '../../data/db';
import { useLive } from '../../lib/hooks';
import { useRoute, setQuery } from '../../lib/router';
import { Button, Card, Drawer, Empty, PageHead, SearchInput, Seg, Menu, confirmDialog, toast } from '../../components/ui';
import { RecordDrawer, type Field } from '../../components/Form';
import { FileImage } from '../../components/Files';
import { MiniCalendar } from '../../components/MiniCalendar';
import { renderMarkdown, plainText } from '../../lib/markdown';
import { todayKey } from '../../domain/dates';
import { fmtDate } from '../../domain/format';
import { releaseFile } from '../../data/files';
import { moduleName } from '../../app/registry';

const fields: Field[] = [
  { key: 'date', label: 'Date', type: 'date', required: true },
  { key: 'title', label: 'Title (optional)', type: 'text' },
  { key: 'body', label: 'Entry', type: 'markdown', placeholder: 'Write freely. Markdown works: **bold**, *italic*, # headings, - lists, > quotes', required: true },
  { key: 'tags', label: 'Tags', type: 'tags' },
  { key: 'photoIds', label: 'Photos', type: 'images' },
  { key: 'pinned', label: 'Pin this entry', type: 'check' },
  { key: 'favorite', label: 'Favourite', type: 'check' },
];

export default function Journal() {
  const r = useRoute();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<'all' | 'pinned' | 'favorite' | 'archived'>('all');
  const [day, setDay] = useState<string | null>(null);
  const [tag, setTag] = useState('');
  const [editing, setEditing] = useState<Partial<Row> | null>(null);
  const [reading, setReading] = useState<Row | null>(null);
  const entries = useLive(() => table('journal').toArray(), []) || [];
  useEffect(() => {
    if (r.query.new) { setEditing({ date: todayKey() }); setQuery({ new: undefined }); }
    if (r.query.open) table('journal').get(r.query.open).then((e) => { if (e) setReading(e); setQuery({ open: undefined }); });
  }, [r.query.new, r.query.open]);

  const tags = useMemo(() => [...new Set(entries.flatMap((e) => e.tags || []))].sort(), [entries]);
  const marks = useMemo(() => { const m: Record<string, string[]> = {}; for (const e of entries) if (!e.archived) (m[e.date] ||= []).push(''); return m; }, [entries]);
  const list = entries
    .filter((e) => (filter === 'archived' ? e.archived : !e.archived))
    .filter((e) => filter !== 'pinned' || e.pinned).filter((e) => filter !== 'favorite' || e.favorite)
    .filter((e) => !day || e.date === day).filter((e) => !tag || (e.tags || []).includes(tag))
    .filter((e) => !q || [e.title, e.body, ...(e.tags || [])].some((s) => s?.toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  const current = reading ? entries.find((e) => e.id === reading.id) || null : null;

  return (
    <div>
      <PageHead title={moduleName('journal')} sub="Private to this browser on this device.">
        <Button variant="primary" icon="plus" onClick={() => setEditing({ date: day || todayKey() })}>New entry</Button>
      </PageHead>
      <div class="split">
        <aside class="split__side stack">
          <Card variant="veil"><MiniCalendar value={day || undefined} marks={marks} onPick={(d) => setDay(day === d ? null : d)} /></Card>
          {day && <Button size="sm" onClick={() => setDay(null)}>Show all dates</Button>}
          {!!tags.length && <Card variant="plain" title="Tags"><div class="hstack" style={{ gap: 6 }}>{tags.map((t) => <button class="chip chip--btn" aria-pressed={tag === t} onClick={() => setTag(tag === t ? '' : t)}>{t}</button>)}</div></Card>}
        </aside>
        <div>
          <div class="toolbar">
            <SearchInput value={q} onInput={setQ} placeholder="Search your journal" />
            <Seg value={filter} onChange={setFilter} label="Filter entries" options={[{ id: 'all', label: 'All' }, { id: 'pinned', label: 'Pinned' }, { id: 'favorite', label: 'Favourites' }, { id: 'archived', label: 'Archive' }]} />
          </div>
          {!list.length ? <Card><Empty icon="journal" title={entries.length ? 'No entries match' : 'Your journal is empty'} text={entries.length ? undefined : 'A quiet place for your thoughts. Entries never leave this device.'} action={<Button variant="primary" onClick={() => setEditing({ date: day || todayKey() })}>Write an entry</Button>} /></Card> : (
            <div class="stack">
              {list.map((e) => (
                <Card class="jentry clickable" onClick={() => setReading(e)}>
                  <div class="spread">
                    <span class="jentry__date">{fmtDate(e.date, { long: true, weekday: true })}{e.pinned ? ' · Pinned' : ''}</span>
                    <span class="hstack" style={{ gap: 2 }}>{e.favorite && <span aria-label="Favourite" title="Favourite">♥</span>}
                      <Menu items={[
                        { label: 'Edit', icon: 'edit', run: () => setEditing(e) },
                        { label: e.pinned ? 'Unpin' : 'Pin', icon: 'pin', run: () => save('journal', { id: e.id, pinned: !e.pinned }) },
                        { label: e.favorite ? 'Remove favourite' : 'Favourite', icon: 'heart', run: () => save('journal', { id: e.id, favorite: !e.favorite }) },
                        { label: e.archived ? 'Unarchive' : 'Archive', icon: 'archive', run: () => save('journal', { id: e.id, archived: !e.archived }) },
                        { label: 'Delete', icon: 'trash', danger: true, run: () => deleteEntry(e) },
                      ]} /></span>
                  </div>
                  {e.title && <div class="jentry__title">{e.title}</div>}
                  <p class="muted" style={{ marginTop: e.title ? 0 : 8 }}>{plainText(e.body, 260)}</p>
                  <div class="hstack" style={{ gap: 6 }}>
                    {(e.photoIds || []).slice(0, 4).map((id: string) => <FileImage id={id} style={{ width: 64, height: 64, objectFit: 'cover', borderRadius: 10 }} />)}
                    {(e.tags || []).map((t: string) => <span class="chip chip--outline">{t}</span>)}
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      </div>
      {current && (
        <Drawer title={current.title || fmtDate(current.date, { long: true })} wide onClose={() => setReading(null)} headActions={<Button size="sm" icon="edit" onClick={() => { setEditing(current); setReading(null); }}>Edit</Button>}>
          <article class="reader">
            <div class="jentry__date">{fmtDate(current.date, { long: true, weekday: true })}</div>
            <div class="md" style={{ marginTop: 12 }} dangerouslySetInnerHTML={{ __html: renderMarkdown(current.body) }} />
            {!!(current.photoIds || []).length && <div class="grid-auto" style={{ marginTop: 18 }}>{current.photoIds.map((id: string) => <FileImage id={id} style={{ width: '100%', borderRadius: 12 }} />)}</div>}
            {!!(current.tags || []).length && <div class="hstack" style={{ marginTop: 16, gap: 6 }}>{current.tags.map((t: string) => <span class="chip">{t}</span>)}</div>}
          </article>
        </Drawer>
      )}
      {editing && <RecordDrawer tableName="journal" title={editing.id ? 'Edit entry' : 'New entry'} fields={fields} wide initial={{ tags: [], photoIds: [], ...editing }} onClose={() => setEditing(null)}
        beforeDelete={async (e) => { if (await deleteEntry(e as Row)) setEditing(null); return false; }} />}
    </div>
  );
}

async function deleteEntry(e: Row): Promise<boolean> {
  if (!(await confirmDialog({ title: 'Delete this journal entry?', message: 'It will be permanently removed from this device, including its photos.', confirm: 'Delete', danger: true }))) return false;
  await remove('journal', e.id);
  for (const id of e.photoIds || []) await releaseFile(id);
  toast('Entry deleted');
  return true;
}
