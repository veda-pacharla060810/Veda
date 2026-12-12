import { useEffect, useMemo, useState } from 'preact/hooks';
import { table, save, remove, type Row } from '../../data/db';
import { useLive } from '../../lib/hooks';
import { useRoute, setQuery } from '../../lib/router';
import { uiGet, uiSet } from '../../data/prefs';
import { Button, Card, Drawer, Empty, PageHead, SearchInput, Seg, Menu, Modal, confirmDialog, toast, errorToast } from '../../components/ui';
import { FormFields, validateFields, TagInput, type Field } from '../../components/Form';
import { AttachmentsField } from '../../components/Attachments';
import { Icon } from '../../components/Icon';
import { renderMarkdown, plainText } from '../../lib/markdown';
import { fmtDate } from '../../domain/format';
import { releaseFile } from '../../data/files';
import { moduleName } from '../../app/registry';

type Filter = 'all' | 'pinned' | 'favorite' | 'archived' | 'unfiled' | `folder:${string}` | `tag:${string}`;

export default function Vault() {
  const r = useRoute();
  const [filter, setFilter] = useState<Filter>('all');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<'updated' | 'created' | 'title'>(uiGet('vaultSort', 'updated'));
  const [editing, setEditing] = useState<Partial<Row> | null>(null);
  const [folderEdit, setFolderEdit] = useState<Partial<Row> | null>(null);
  const notes = useLive(() => table('notes').toArray(), []) || [];
  const folders = useLive(() => table('noteFolders').toArray(), []) || [];
  useEffect(() => {
    if (r.query.new) { setEditing({ folderId: filter.startsWith('folder:') ? filter.slice(7) : null }); setQuery({ new: undefined }); }
    if (r.query.open) table('notes').get(r.query.open).then((n) => { if (n) setEditing(n); setQuery({ open: undefined }); });
  }, [r.query.new, r.query.open]);
  useEffect(() => uiSet('vaultSort', sort), [sort]);

  const tags = useMemo(() => [...new Set(notes.flatMap((n) => n.tags || []))].sort(), [notes]);
  const descendants = (id: string): string[] => [id, ...folders.filter((f) => f.parentId === id).flatMap((f) => descendants(f.id))];
  const list = notes.filter((n) => {
    if (filter === 'archived') { if (!n.archived) return false; } else if (n.archived) return false;
    if (filter === 'pinned' && !n.pinned) return false;
    if (filter === 'favorite' && !n.favorite) return false;
    if (filter === 'unfiled' && n.folderId) return false;
    if (filter.startsWith('folder:') && !descendants(filter.slice(7)).includes(n.folderId)) return false;
    if (filter.startsWith('tag:') && !(n.tags || []).includes(filter.slice(4))) return false;
    if (q && ![n.title, n.body, ...(n.tags || [])].some((s) => s?.toLowerCase().includes(q.toLowerCase()))) return false;
    return true;
  }).sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (sort === 'title' ? (a.title || '').localeCompare(b.title || '') : sort === 'created' ? b.createdAt.localeCompare(a.createdAt) : b.updatedAt.localeCompare(a.updatedAt)));

  const FolderNode = ({ f, depth }: { f: Row; depth: number }) => (
    <>
      <div class="hstack" style={{ gap: 0, flexWrap: 'nowrap' }}>
        <button style={{ paddingLeft: 10 + depth * 14 }} aria-current={filter === `folder:${f.id}`} onClick={() => setFilter(`folder:${f.id}`)}><Icon name="folder" /><span class="ellipsis">{f.name}</span><span class="count">{notes.filter((n) => !n.archived && descendants(f.id).includes(n.folderId)).length}</span></button>
        <Menu items={[
          { label: 'New subfolder', icon: 'plus', run: () => setFolderEdit({ parentId: f.id }) },
          { label: 'Rename', icon: 'edit', run: () => setFolderEdit(f) },
          { label: 'Delete folder', icon: 'trash', danger: true, run: () => deleteFolder(f) },
        ]} />
      </div>
      {folders.filter((c) => c.parentId === f.id).sort((a, b) => a.name.localeCompare(b.name)).map((c) => <FolderNode f={c} depth={depth + 1} />)}
    </>
  );
  const deleteFolder = async (f: Row) => {
    const ids = descendants(f.id);
    const inside = notes.filter((n) => ids.includes(n.folderId)).length;
    if (!(await confirmDialog({ title: `Delete folder “${f.name}”?`, message: inside ? `${inside} note(s) inside will be kept and moved to “Unfiled”. Subfolders are removed.` : 'Subfolders are removed too.', confirm: 'Delete folder', danger: true }))) return;
    for (const n of notes.filter((n) => ids.includes(n.folderId))) await save('notes', { id: n.id, folderId: null });
    for (const id of ids) await remove('noteFolders', id);
    if (filter.startsWith('folder:')) setFilter('all');
  };

  return (
    <div>
      <PageHead title={moduleName('vault')} sub={`${notes.filter((n) => !n.archived).length} notes`}>
        <Button icon="folder" onClick={() => setFolderEdit({ parentId: null })}>New folder</Button>
        <Button variant="primary" icon="plus" onClick={() => setEditing({ folderId: filter.startsWith('folder:') ? filter.slice(7) : null })}>New note</Button>
      </PageHead>
      <div class="split">
        <aside class="split__side card" style={{ padding: 10 }}>
          <div class="folder-tree">
            {([['all', 'All notes', 'vault'], ['pinned', 'Pinned', 'pin'], ['favorite', 'Favourites', 'star'], ['unfiled', 'Unfiled', 'file'], ['archived', 'Archive', 'archive']] as const).map(([id, label, icon]) => (
              <button aria-current={filter === id} onClick={() => setFilter(id)}><Icon name={icon} />{label}</button>
            ))}
            {!!folders.length && <div class="nav__group" style={{ padding: '12px 10px 4px' }}>Folders</div>}
            {folders.filter((f) => !f.parentId).sort((a, b) => a.name.localeCompare(b.name)).map((f) => <FolderNode f={f} depth={0} />)}
            {!!tags.length && <div class="nav__group" style={{ padding: '12px 10px 4px' }}>Tags</div>}
            {tags.map((t) => <button aria-current={filter === `tag:${t}`} onClick={() => setFilter(`tag:${t}`)}><span style={{ width: 16, textAlign: 'center' }}>#</span>{t}</button>)}
          </div>
        </aside>
        <div>
          <div class="toolbar">
            <SearchInput value={q} onInput={setQ} placeholder="Search notes" />
            <span class="grow" />
            <Seg value={sort} onChange={setSort} label="Sort notes" options={[{ id: 'updated', label: 'Modified' }, { id: 'created', label: 'Created' }, { id: 'title', label: 'A–Z' }]} />
          </div>
          {!list.length ? <Card><Empty icon="vault" title={notes.length ? 'No notes here' : 'Your vault is empty'} text={notes.length ? undefined : 'Store ideas, research and references. Organise them in any folders and tags you like.'} action={<Button variant="primary" onClick={() => setEditing({})}>New note</Button>} /></Card> : (
            <div class="grid-auto" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))' }}>
              {list.map((n) => (
                <Card class="clickable" onClick={() => setEditing(n)}>
                  <div class="spread" style={{ alignItems: 'flex-start' }}>
                    <h3 class="card__title" style={{ fontSize: 'var(--fs-base)' }}>{n.pinned && '📌 '}{n.title || 'Untitled note'}</h3>
                    {n.favorite && <span aria-label="Favourite">★</span>}
                  </div>
                  <p class="small muted" style={{ margin: '8px 0', minHeight: 40 }}>{plainText(n.body, 150) || 'Empty note'}</p>
                  <div class="row__meta">
                    <span>Edited {fmtDate(n.updatedAt.slice(0, 10))}</span>
                    {n.folderId && <span><Icon name="folder" size={12} /> {folders.find((f) => f.id === n.folderId)?.name}</span>}
                    {!!(n.attachmentIds || []).length && <span>📎 {n.attachmentIds.length}</span>}
                    {(n.tags || []).slice(0, 3).map((t: string) => <span class="chip chip--outline">{t}</span>)}
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      </div>
      {editing && <NoteEditor note={editing} folders={folders} onClose={() => setEditing(null)} />}
      {folderEdit && <FolderModal folder={folderEdit} folders={folders} onClose={() => setFolderEdit(null)} />}
    </div>
  );
}

function FolderModal({ folder, folders, onClose }: { folder: Partial<Row>; folders: Row[]; onClose: () => void }) {
  const [name, setName] = useState(folder.name || '');
  const submit = async () => { if (!name.trim()) return; await save('noteFolders', { ...folder, name: name.trim() }); onClose(); };
  return (
    <Modal title={folder.id ? 'Rename folder' : folder.parentId ? `New folder in “${folders.find((f) => f.id === folder.parentId)?.name}”` : 'New folder'} onClose={onClose}
      actions={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!name.trim()} onClick={submit}>Save</Button></>}>
      <form onSubmit={(e) => { e.preventDefault(); submit(); }}><div class="field"><label for="fold-name">Folder name</label><input id="fold-name" class="input" value={name} onInput={(e) => setName((e.target as HTMLInputElement).value)} /></div></form>
    </Modal>
  );
}

export function folderOptions(folders: Row[], parent: string | null = null, depth = 0): { value: string; label: string }[] {
  return folders.filter((f) => (f.parentId || null) === parent).sort((a, b) => a.name.localeCompare(b.name))
    .flatMap((f) => [{ value: f.id, label: `${'— '.repeat(depth)}${f.name}` }, ...folderOptions(folders, f.id, depth + 1)]);
}

function NoteEditor({ note, folders, onClose }: { note: Partial<Row>; folders: Row[]; onClose: () => void }) {
  const [v, setV] = useState<Record<string, any>>({ title: '', body: '', tags: [], attachmentIds: [], ...note });
  const [mode, setMode] = useState<'write' | 'preview'>(note.id && note.body ? 'preview' : 'write');
  const isNew = !note.id;
  const submit = async () => {
    if (!v.title?.trim() && !v.body?.trim()) return toast('Add a title or some text first.', { kind: 'error' });
    try { await save('notes', v); toast(isNew ? 'Note saved' : 'Changes saved'); onClose(); } catch (e) { errorToast(e, 'Could not save note'); }
  };
  const del = async () => {
    if (!(await confirmDialog({ title: `Delete “${note.title || 'this note'}”?`, message: 'The note and its attachments are removed from this device.', confirm: 'Delete', danger: true }))) return;
    await remove('notes', note.id!);
    for (const id of note.attachmentIds || []) await releaseFile(id);
    onClose();
  };
  return (
    <Drawer title={isNew ? 'New note' : v.title || 'Note'} wide onClose={onClose}
      headActions={<Seg value={mode} onChange={setMode} label="Editor mode" options={[{ id: 'write', label: 'Write' }, { id: 'preview', label: 'Preview' }]} />}
      foot={<>
        <div class="hstack">{!isNew && <Button variant="danger" icon="trash" onClick={del}>Delete</Button>}
          <Button size="sm" icon="pin" onClick={() => setV({ ...v, pinned: !v.pinned })}>{v.pinned ? 'Unpin' : 'Pin'}</Button>
          <Button size="sm" icon="star" onClick={() => setV({ ...v, favorite: !v.favorite })}>{v.favorite ? 'Unfavourite' : 'Favourite'}</Button>
          <Button size="sm" icon="archive" onClick={() => setV({ ...v, archived: !v.archived })}>{v.archived ? 'Unarchive' : 'Archive'}</Button></div>
        <div class="hstack"><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={submit}>Save</Button></div>
      </>}>
      <div class="stack">
        <input class="input" style={{ fontFamily: 'var(--font-serif)', fontSize: 'var(--fs-xl)', minHeight: 52, background: 'transparent', border: 0, borderBottom: '1px solid var(--line)', borderRadius: 0, padding: '6px 0' }}
          placeholder="Title" aria-label="Note title" value={v.title} onInput={(e) => setV({ ...v, title: (e.target as HTMLInputElement).value })} />
        {mode === 'write'
          ? <textarea class="textarea textarea--tall" style={{ minHeight: 320 }} aria-label="Note body (Markdown)" placeholder="Write in Markdown…" value={v.body} onInput={(e) => setV({ ...v, body: (e.target as HTMLTextAreaElement).value })} />
          : <div class="md card card--sunk" style={{ minHeight: 200 }} dangerouslySetInnerHTML={{ __html: renderMarkdown(v.body || '*Nothing written yet.*') }} />}
        <div class="form-grid">
          <div class="field"><label for="n-folder">Folder</label>
            <select id="n-folder" class="select" value={v.folderId || ''} onChange={(e) => setV({ ...v, folderId: (e.target as HTMLSelectElement).value || null })}>
              <option value="">Unfiled</option>{folderOptions(folders).map((o) => <option value={o.value}>{o.label}</option>)}
            </select></div>
          <div class="field"><label>Tags</label><TagInput value={v.tags || []} onChange={(t) => setV({ ...v, tags: t })} /></div>
          <div class="field span-2"><label>Attachments and images</label><AttachmentsField value={v.attachmentIds || []} onChange={(ids) => setV({ ...v, attachmentIds: ids })} /></div>
        </div>
        {!isNew && <p class="xs muted">Created {fmtDate(note.createdAt!.slice(0, 10), { long: true })} · Last modified {fmtDate(note.updatedAt!.slice(0, 10), { long: true })}</p>}
      </div>
    </Drawer>
  );
}
