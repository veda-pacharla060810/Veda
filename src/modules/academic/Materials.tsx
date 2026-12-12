import { useEffect, useMemo, useState } from 'preact/hooks';
import { table, save, remove, type Row, type TableName } from '../../data/db';
import { storeFile, kindOf, downloadBlob, releaseFile, findDuplicate, hasRoomFor, StorageFullError, type FileKind } from '../../data/files';
import { link, unlink, linkedTo, linkedFrom, TYPE_LABEL } from '../../data/links';
import { useLive } from '../../lib/hooks';
import { useRoute, setQuery, navigate } from '../../lib/router';
import { uiGet, uiSet } from '../../data/prefs';
import { Button, Card, Drawer, Empty, Modal, SearchInput, Seg, Menu, confirmDialog, toast, errorToast } from '../../components/ui';
import { TagInput } from '../../components/Form';
import { DropZone, FilePreview, FileImage, KindBadge, useFile } from '../../components/Files';
import { Icon } from '../../components/Icon';
import { fmtBytes, fmtDate, relDay } from '../../domain/format';
import { useStorageEstimate } from '../../app/storage';

const KIND_LABEL: Record<FileKind, string> = { pdf: 'PDF', slides: 'Presentations', doc: 'Documents', sheet: 'Spreadsheets', image: 'Images', text: 'Text', other: 'Other' };
type Place = 'all' | 'recent' | 'pinned' | 'favorites' | 'unfiled' | `class:${string}` | `folder:${string}`;
const BIG_FILE = 200 * 1024 * 1024;

export function Materials() {
  const r = useRoute();
  const [place, setPlace] = useState<Place>((r.query.place as Place) || 'all');
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<string>('');
  const [tag, setTag] = useState('');
  const [sort, setSort] = useState<string>(uiGet('matSort', 'date'));
  const [view, setView] = useState<'grid' | 'list'>(uiGet('matView', 'grid'));
  const [open, setOpen] = useState<string | null>(null);
  const [uploads, setUploads] = useState<{ name: string; status: 'saving' | 'done' | 'error'; msg?: string }[]>([]);
  const [folderEdit, setFolderEdit] = useState<Partial<Row> | null>(null);
  const [moving, setMoving] = useState<Row | null>(null);
  const [treeOpen, setTreeOpen] = useState(false);
  useEffect(() => setTreeOpen(false), [place]);
  const mats = useLive(() => table('materials').toArray(), []) || [];
  const folders = useLive(() => table('materialFolders').toArray(), []) || [];
  const classes = useLive(() => table('classes').toArray(), []) || [];
  const est = useStorageEstimate();
  useEffect(() => uiSet('matSort', sort), [sort]);
  useEffect(() => uiSet('matView', view), [view]);
  useEffect(() => {
    if (r.query.open) { setOpen(r.query.open); setQuery({ open: undefined }); }
    if (r.query.new) { setQuery({ new: undefined }); setTimeout(() => (document.getElementById('mat-upload') as HTMLInputElement)?.click(), 200); }
  }, [r.query.open, r.query.new]);

  const descendants = (id: string): string[] => [id, ...folders.filter((f) => f.parentId === id).flatMap((f) => descendants(f.id))];
  const curClass = place.startsWith('class:') ? place.slice(6) : place.startsWith('folder:') ? folders.find((f) => f.id === place.slice(7))?.classId || null : null;
  const curFolder = place.startsWith('folder:') ? place.slice(7) : null;
  const allTags = useMemo(() => [...new Set(mats.flatMap((m) => m.tags || []))].sort(), [mats]);
  const usedBytes = useLive(async () => { const ids = mats.map((m) => m.fileId); return (await table('files').bulkGet(ids)).reduce((s, f) => s + (f?.size || 0), 0); }, [mats.length]) || 0;

  const visible = mats.filter((m) => {
    if (place === 'pinned' && !m.pinned) return false;
    if (place === 'favorites' && !m.favorite) return false;
    if (place === 'unfiled' && (m.classId || m.folderId)) return false;
    if (place.startsWith('class:') && m.classId !== place.slice(6)) return false;
    if (curFolder && !descendants(curFolder).includes(m.folderId)) return false;
    if (kind && m.kind !== kind) return false;
    if (tag && !(m.tags || []).includes(tag)) return false;
    if (q) {
      const n = q.toLowerCase();
      const cls = classes.find((c) => c.id === m.classId)?.name || '';
      const path = folderPath(folders, m.folderId).join(' ');
      if (![m.name, m.description, cls, path, ...(m.tags || [])].some((s) => s?.toLowerCase().includes(n))) return false;
    }
    return true;
  }).sort((a, b) => {
    if (place === 'recent') return b.createdAt.localeCompare(a.createdAt);
    switch (sort) {
      case 'name': return a.name.localeCompare(b.name);
      case 'type': return a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name);
      case 'class': return (classes.find((c) => c.id === a.classId)?.name || '~').localeCompare(classes.find((c) => c.id === b.classId)?.name || '~');
      default: return b.createdAt.localeCompare(a.createdAt);
    }
  });
  const shown = place === 'recent' ? visible.slice(0, 30) : visible;

  const upload = async (files: File[]) => {
    const queue = files.map((f) => ({ name: f.name, status: 'saving' as const }));
    setUploads(queue);
    const total = files.reduce((s, f) => s + f.size, 0);
    if (!(await hasRoomFor(total))) {
      setUploads(files.map((f) => ({ name: f.name, status: 'error', msg: 'Not enough browser storage left.' })));
      return toast(new StorageFullError().message, { kind: 'error', ms: 9000 });
    }
    for (const [i, f] of files.entries()) {
      const set = (p: any) => setUploads((u) => u.map((x, j) => (j === i ? { ...x, ...p } : x)));
      try {
        if (f.size > BIG_FILE && !(await confirmDialog({ title: `“${f.name}” is ${fmtBytes(f.size)}`, message: 'Large files use a lot of browser storage and make backups bigger. Store it anyway?', confirm: 'Store it' }))) { set({ status: 'error', msg: 'Skipped' }); continue; }
        const dup = await findDuplicate(f);
        let fileId: string;
        if (dup && (await confirmDialog({ title: 'This file is already stored', message: `“${f.name}” is identical to “${dup.name}”. Reuse the stored copy instead of saving it twice?`, confirm: 'Reuse stored copy', cancel: 'Save another copy' }))) fileId = dup.id;
        else fileId = await storeFile(f);
        await save('materials', {
          fileId, fileName: f.name, name: f.name.replace(/\.[^.]+$/, ''), kind: kindOf(f.name, f.type), size: f.size,
          classId: curClass, folderId: curFolder, tags: [], description: '', pinned: false, favorite: false,
        });
        set({ status: 'done' });
      } catch (e: any) {
        set({ status: 'error', msg: e?.message || 'Upload failed' });
        errorToast(e, `Could not save ${f.name}`);
        if (e instanceof StorageFullError) break;
      }
    }
    setTimeout(() => setUploads((u) => (u.every((x) => x.status !== 'saving') ? u.filter((x) => x.status === 'error') : u)), 2500);
  };

  const placeTitle = place === 'all' ? 'All materials' : place === 'recent' ? 'Recent uploads' : place === 'pinned' ? 'Pinned' : place === 'favorites' ? 'Favourites' : place === 'unfiled' ? 'Unfiled'
    : place.startsWith('class:') ? classes.find((c) => c.id === place.slice(6))?.name || 'Class' : folderPath(folders, curFolder).join(' / ');
  const pinned = mats.filter((m) => m.pinned);

  const FolderNode = ({ f, depth }: { f: Row; depth: number }) => (
    <>
      <div class="hstack" style={{ gap: 0, flexWrap: 'nowrap' }}>
        <button style={{ paddingLeft: 10 + depth * 14 }} aria-current={place === `folder:${f.id}`} onClick={() => setPlace(`folder:${f.id}`)}
          onDragOver={(e) => e.preventDefault()} onDrop={(e) => { const id = e.dataTransfer?.getData('text/veda-material'); if (id) save('materials', { id, folderId: f.id, classId: f.classId || null }).then(() => toast(`Moved to ${f.name}`)); }}>
          <Icon name="folder" /><span class="ellipsis">{f.name}</span><span class="count">{mats.filter((m) => descendants(f.id).includes(m.folderId)).length}</span></button>
        <Menu items={[
          { label: 'New subfolder', icon: 'plus', run: () => setFolderEdit({ parentId: f.id, classId: f.classId || null }) },
          { label: 'Rename', icon: 'edit', run: () => setFolderEdit(f) },
          { label: 'Delete folder', icon: 'trash', danger: true, run: () => deleteFolder(f) },
        ]} />
      </div>
      {folders.filter((c) => c.parentId === f.id).sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.name.localeCompare(b.name)).map((c) => <FolderNode f={c} depth={depth + 1} />)}
    </>
  );
  const deleteFolder = async (f: Row) => {
    const ids = descendants(f.id);
    const inside = mats.filter((m) => ids.includes(m.folderId));
    let mode: 'move' | 'delete' | null = 'move';
    if (inside.length) {
      const keep = await confirmDialog({ title: `Delete folder “${f.name}”?`, message: `It contains ${inside.length} material(s). Choose “Keep materials” to move them up to the parent folder, or cancel.`, confirm: 'Keep materials, delete folder' });
      if (!keep) {
        const delAll = await confirmDialog({ title: `Delete the folder AND its ${inside.length} material(s)?`, message: 'The files are permanently removed from this device. Links from assignments and exams are removed too.', confirm: 'Delete everything', danger: true, typeToConfirm: 'DELETE' });
        mode = delAll ? 'delete' : null;
      }
    } else if (!(await confirmDialog({ title: `Delete folder “${f.name}”?`, confirm: 'Delete', danger: true }))) mode = null;
    if (!mode) return;
    for (const m of inside) {
      if (mode === 'move') await save('materials', { id: m.id, folderId: f.parentId || null });
      else { await remove('materials', m.id); await releaseFile(m.fileId); await releaseFile(m.coverFileId); }
    }
    for (const id of ids) await remove('materialFolders', id);
    setPlace(f.parentId ? `folder:${f.parentId}` : f.classId ? `class:${f.classId}` : 'all');
  };

  const active = classes.filter((c) => !c.archived).sort((a, b) => a.name.localeCompare(b.name));
  const archived = classes.filter((c) => c.archived);
  return (
    <div class="split">
      <aside class={'split__side card folder-side' + (treeOpen ? ' open' : '')} style={{ padding: 10 }}>
        <button class="btn btn--quiet folder-side__toggle" aria-expanded={treeOpen} onClick={() => setTreeOpen(!treeOpen)}><Icon name="folder" /><span class="grow ellipsis" style={{ textAlign: 'left' }}>{placeTitle}</span><Icon name={treeOpen ? 'chevU' : 'chevD'} /></button>
        <div class="folder-tree folder-side__body">
          <button aria-current={place === 'all'} onClick={() => setPlace('all')}><Icon name="grid" />All materials<span class="count">{mats.length}</span></button>
          <button aria-current={place === 'recent'} onClick={() => setPlace('recent')}><Icon name="clock" />Recent</button>
          <button aria-current={place === 'pinned'} onClick={() => setPlace('pinned')}><Icon name="pin" />Pinned<span class="count">{pinned.length}</span></button>
          <button aria-current={place === 'favorites'} onClick={() => setPlace('favorites')}><Icon name="star" />Favourites</button>
          <div class="nav__group" style={{ padding: '12px 10px 4px' }}>Classes</div>
          {!active.length && <p class="xs muted" style={{ padding: '0 10px' }}>Add classes to get a folder for each one.</p>}
          {[...active, ...archived].map((c) => (
            <>
              <div class="hstack" style={{ gap: 0, flexWrap: 'nowrap' }}>
                <button aria-current={place === `class:${c.id}`} onClick={() => setPlace(`class:${c.id}`)}
                  onDragOver={(e) => e.preventDefault()} onDrop={(e) => { const id = e.dataTransfer?.getData('text/veda-material'); if (id) save('materials', { id, classId: c.id, folderId: null }).then(() => toast(`Moved to ${c.name}`)); }}>
                  <span class="dot" style={{ background: c.color }} /><span class="ellipsis">{c.name}{c.archived ? ' (archived)' : ''}</span><span class="count">{mats.filter((m) => m.classId === c.id).length}</span></button>
                <Menu items={[{ label: 'New subfolder', icon: 'plus', run: () => setFolderEdit({ parentId: null, classId: c.id }) }]} />
              </div>
              {folders.filter((f) => !f.parentId && f.classId === c.id).sort((a, b) => a.name.localeCompare(b.name)).map((f) => <FolderNode f={f} depth={1} />)}
            </>
          ))}
          <div class="nav__group" style={{ padding: '12px 10px 4px' }}>Other folders</div>
          {folders.filter((f) => !f.parentId && !f.classId).sort((a, b) => a.name.localeCompare(b.name)).map((f) => <FolderNode f={f} depth={0} />)}
          <button aria-current={place === 'unfiled'} onClick={() => setPlace('unfiled')}><Icon name="file" />Unfiled<span class="count">{mats.filter((m) => !m.classId && !m.folderId).length}</span></button>
          <button onClick={() => setFolderEdit({ parentId: curFolder, classId: curClass })}><Icon name="plus" />New folder{curFolder || curClass ? ' here' : ''}</button>
        </div>
        <div class="divider folder-side__body" />
        <div class="xs muted folder-side__body" style={{ padding: '0 10px 6px' }}>
          <b>{fmtBytes(usedBytes)}</b> in study materials{est?.quota ? <> · {fmtBytes(est.usage)} of {fmtBytes(est.quota)} browser storage used</> : null}
          {est?.quota ? <div class={'bar' + (est.usage / est.quota > 0.8 ? ' bar--over' : '')} style={{ marginTop: 6, height: 5 }}><i style={{ width: Math.max(2, (est.usage / est.quota) * 100) + '%' }} /></div> : null}
        </div>
      </aside>

      <div>
        <div class="toolbar">
          <SearchInput value={q} onInput={setQ} placeholder="Search name, class, tag, folder…" />
          <select class="select" style={{ width: 'auto' }} aria-label="File type" value={kind} onChange={(e) => setKind((e.target as HTMLSelectElement).value)}>
            <option value="">All types</option>{Object.entries(KIND_LABEL).map(([k, l]) => <option value={k}>{l}</option>)}
          </select>
          {!!allTags.length && <select class="select" style={{ width: 'auto' }} aria-label="Tag" value={tag} onChange={(e) => setTag((e.target as HTMLSelectElement).value)}><option value="">All tags</option>{allTags.map((t) => <option value={t}>{t}</option>)}</select>}
          <select class="select" style={{ width: 'auto' }} aria-label="Sort by" value={sort} onChange={(e) => setSort((e.target as HTMLSelectElement).value)}>
            <option value="date">Date added</option><option value="name">Name</option><option value="type">File type</option><option value="class">Class</option>
          </select>
          <Seg value={view} onChange={setView} label="Layout" options={[{ id: 'grid', label: <Icon name="grid" />, title: 'Grid view' }, { id: 'list', label: <Icon name="list" />, title: 'List view' }]} />
          <label class="btn btn--primary" style={{ cursor: 'pointer' }}><Icon name="upload" />Upload
            <input id="mat-upload" type="file" multiple class="sr-only" onChange={(e) => { const fs = [...((e.target as HTMLInputElement).files || [])]; (e.target as HTMLInputElement).value = ''; fs.length && upload(fs); }} />
          </label>
        </div>

        {!!uploads.length && (
          <Card class="card--flat" style={{ marginBottom: 14 }}>
            <div class="stack-sm">{uploads.map((u) => (
              <div class="spread small"><span class="ellipsis" style={{ maxWidth: '70%' }}>{u.name}</span>
                <span class={u.status === 'error' ? 'badge-high' : u.status === 'done' ? 'badge-low' : 'muted'}>{u.status === 'saving' ? 'Saving…' : u.status === 'done' ? 'Saved' : u.msg || 'Failed'}</span></div>
            ))}</div>
            {uploads.some((u) => u.status === 'error') && <Button size="sm" variant="quiet" onClick={() => setUploads([])}>Dismiss</Button>}
          </Card>
        )}

        {place === 'all' && !q && !kind && !tag && pinned.length > 0 && (
          <div style={{ marginBottom: 18 }}>
            <h3 class="small muted" style={{ fontFamily: 'var(--font-sans)', textTransform: 'uppercase', letterSpacing: '.08em', fontWeight: 650, marginBottom: 8 }}>Pinned</h3>
            <div class="hstack">{pinned.slice(0, 8).map((m) => <button class="chip chip--outline chip--btn" style={{ height: 30, fontSize: 12 }} onClick={() => setOpen(m.id)}><KindBadge kind={m.kind} name={m.fileName} />{m.name}</button>)}</div>
          </div>
        )}

        <div class="spread" style={{ marginBottom: 12 }}>
          <h2 style={{ fontSize: 'var(--fs-xl)' }}>{placeTitle}</h2>
          <span class="small muted">{shown.length} item{shown.length === 1 ? '' : 's'}</span>
        </div>

        <DropZone onFiles={upload}>
          {!shown.length ? (
            <label class="empty card card--sunk" style={{ cursor: 'pointer', borderStyle: 'dashed' }}>
              <div class="empty__mark"><Icon name="upload" /></div>
              <div class="empty__title">{mats.length ? 'Nothing here yet' : 'Your study library is empty'}</div>
              <p class="empty__text">{mats.length ? 'Drop files here, or upload them into this folder.' : 'Upload PDFs, slides, worksheets, notes, spreadsheets and images. Drag files anywhere on this area. Everything stays on this device.'}</p>
              <span class="btn btn--primary" style={{ marginTop: 6 }}>Choose files</span>
              <input type="file" multiple class="sr-only" onChange={(e) => { const fs = [...((e.target as HTMLInputElement).files || [])]; (e.target as HTMLInputElement).value = ''; fs.length && upload(fs); }} />
            </label>
          ) : view === 'grid' ? (
            <div class="fgrid">{shown.map((m) => (
              <button class="fcard" draggable onDragStart={(e) => e.dataTransfer?.setData('text/veda-material', m.id)} onClick={() => setOpen(m.id)} aria-label={`${m.name}, ${KIND_LABEL[m.kind as FileKind]}`}>
                <div class="fcard__art">{m.kind === 'image' ? <FileImage id={m.fileId} /> : m.coverFileId ? <FileImage id={m.coverFileId} /> : <Icon name="file" size={34} />}</div>
                <div class="fcard__flags">{m.pinned && <Icon name="pin" />}{m.favorite && <Icon name="star" />}</div>
                <div class="hstack" style={{ gap: 6 }}><KindBadge kind={m.kind} name={m.fileName} /><span class="xs muted">{fmtBytes(m.size)}</span></div>
                <div class="fcard__name">{m.name}</div>
                <div class="xs muted ellipsis">{classes.find((c) => c.id === m.classId)?.name || 'Unfiled'} · {relDay(m.createdAt.slice(0, 10))}</div>
              </button>
            ))}</div>
          ) : (
            <div class="table-wrap"><table class="tbl">
              <thead><tr><th>Name</th><th>Type</th><th class="hide-sm">Class</th><th class="hide-sm">Added</th><th class="hide-sm">Size</th><th /></tr></thead>
              <tbody>{shown.map((m) => (
                <tr class="clickable" draggable onDragStart={(e) => e.dataTransfer?.setData('text/veda-material', m.id)} onClick={() => setOpen(m.id)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && setOpen(m.id)}>
                  <td><b>{m.name}</b>{m.pinned && ' 📌'}{m.favorite && ' ★'}{!!(m.tags || []).length && <div class="xs muted">{m.tags.join(', ')}</div>}</td>
                  <td><KindBadge kind={m.kind} name={m.fileName} /></td>
                  <td class="hide-sm">{classes.find((c) => c.id === m.classId)?.name || <span class="muted">—</span>}</td>
                  <td class="hide-sm num">{fmtDate(m.createdAt.slice(0, 10))}</td>
                  <td class="hide-sm num">{fmtBytes(m.size)}</td>
                  <td onClick={(e) => e.stopPropagation()}><Menu items={[
                    { label: 'Download', icon: 'download', run: () => downloadMaterial(m) },
                    { label: m.pinned ? 'Unpin' : 'Pin', icon: 'pin', run: () => save('materials', { id: m.id, pinned: !m.pinned }) },
                    { label: 'Move…', icon: 'folder', run: () => setMoving(m) },
                    { label: 'Delete', icon: 'trash', danger: true, run: () => deleteMaterial(m) },
                  ]} /></td>
                </tr>
              ))}</tbody>
            </table></div>
          )}
        </DropZone>
      </div>

      {open && <MaterialDrawer id={open} classes={classes} folders={folders} onClose={() => setOpen(null)} onMove={(m) => setMoving(m)} />}
      {folderEdit && <FolderModal folder={folderEdit} classes={classes} folders={folders} onClose={() => setFolderEdit(null)} />}
      {moving && <MoveDialog material={moving} classes={classes} folders={folders} onClose={() => setMoving(null)} />}
    </div>
  );
}

export function folderPath(folders: Row[], id?: string | null): string[] {
  const out: string[] = [];
  let cur = folders.find((f) => f.id === id);
  let guard = 0;
  while (cur && guard++ < 30) { out.unshift(cur.name); cur = folders.find((f) => f.id === cur!.parentId); }
  return out;
}

async function downloadMaterial(m: Row) {
  const f = await table('files').get(m.fileId);
  if (!f) return toast('The file for this material is missing.', { kind: 'error' });
  const ext = m.fileName?.includes('.') ? '.' + m.fileName.split('.').pop() : '';
  downloadBlob(f.blob, m.name.endsWith(ext) ? m.name : m.name + ext);
}

export async function deleteMaterial(m: Row): Promise<boolean> {
  const uses = await linkedFrom('materials', m.id);
  const where = await Promise.all(uses.map(async (l) => { const rec = await table(l.fromType as TableName).get(l.fromId); return `${TYPE_LABEL[l.fromType as TableName] || l.fromType}: ${rec?.title || rec?.name || 'untitled'}`; }));
  const ok = await confirmDialog({
    title: `Delete “${m.name}”?`, danger: true, confirm: 'Delete',
    message: where.length ? <div>It is linked to:<ul style={{ margin: '8px 0', paddingLeft: 18 }}>{where.map((w) => <li>{w}</li>)}</ul>Those links will be removed and the file deleted from this device.</div> : 'The file will be deleted from this device.',
  });
  if (!ok) return false;
  await remove('materials', m.id);
  await releaseFile(m.fileId);
  await releaseFile(m.coverFileId);
  toast('Material deleted');
  return true;
}

function MaterialDrawer({ id, classes, folders, onClose, onMove }: { id: string; classes: Row[]; folders: Row[]; onClose: () => void; onMove: (m: Row) => void }) {
  const m = useLive(() => table('materials').get(id), [id]);
  const file = useFile(m?.fileId);
  const uses = useLive(async () => {
    const ls = await linkedFrom('materials', id);
    return Promise.all(ls.map(async (l) => ({ l, rec: await table(l.fromType as TableName).get(l.fromId) })));
  }, [id]) || [];
  const [linking, setLinking] = useState(false);
  if (m === undefined) return null;
  if (!m) { onClose(); return null; }
  const upd = (p: Partial<Row>) => save('materials', { id: m.id, ...p });
  const routeFor = (t: string, rid: string) => ({ assignments: `academic/assignments`, exams: `academic/exams`, classes: `academic/classes`, tasks: 'tasks' } as any)[t] ? navigate(({ assignments: 'academic/assignments', exams: 'academic/exams', classes: 'academic/classes', tasks: 'tasks' } as any)[t], { open: rid }) : null;
  return (
    <Drawer title={m.name} wide onClose={onClose} headActions={<>
      <Button size="sm" icon="download" onClick={() => downloadMaterial(m)}>Download</Button>
    </>} foot={<>
      <Button variant="danger" icon="trash" onClick={async () => { if (await deleteMaterial(m)) onClose(); }}>Delete</Button>
      <div class="hstack">
        <Button size="sm" icon="pin" onClick={() => upd({ pinned: !m.pinned })}>{m.pinned ? 'Unpin' : 'Pin'}</Button>
        <Button size="sm" icon="star" onClick={() => upd({ favorite: !m.favorite })}>{m.favorite ? 'Unfavourite' : 'Favourite'}</Button>
        <Button size="sm" icon="folder" onClick={() => onMove(m)}>Move</Button>
        <Button size="sm" variant="primary" icon="link" onClick={() => setLinking(true)}>Link to…</Button>
      </div>
    </>}>
      <div class="stack">
        <FilePreview fileId={m.fileId} height="52vh" />
        <div class="form-grid">
          <div class="field span-2"><label for="m-name">Name</label><input id="m-name" class="input" value={m.name} onChange={(e) => { const v = (e.target as HTMLInputElement).value.trim(); if (v) upd({ name: v }); }} /></div>
          <div class="field"><label for="m-class">Class</label>
            <select id="m-class" class="select" value={m.classId || ''} onChange={(e) => upd({ classId: (e.target as HTMLSelectElement).value || null, folderId: null })}>
              <option value="">No class</option>{classes.map((c) => <option value={c.id}>{c.name}{c.archived ? ' (archived)' : ''}</option>)}
            </select></div>
          <div class="field"><label>Folder</label><div class="input" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}><span class="ellipsis">{folderPath(folders, m.folderId).join(' / ') || 'Top level'}</span><button class="btn btn--quiet btn--sm" onClick={() => onMove(m)}>Change</button></div></div>
          <div class="field span-2"><label>Tags</label><TagInput value={m.tags || []} onChange={(t) => upd({ tags: t })} /></div>
          <div class="field span-2"><label for="m-desc">Description / notes</label><textarea id="m-desc" class="textarea" value={m.description || ''} onChange={(e) => upd({ description: (e.target as HTMLTextAreaElement).value })} /></div>
          {(m.kind === 'slides' || m.kind === 'doc' || m.kind === 'other') && <CoverField m={m} />}
        </div>
        <div class="small muted">Uploaded {fmtDate(m.createdAt.slice(0, 10), { long: true })} · {file ? fmtBytes(file.size) : ''} · original file “{m.fileName}”</div>
        <div>
          <h4 style={{ marginBottom: 8 }}>Linked to</h4>
          {!uses.length ? <p class="small muted">Not linked anywhere yet. Use “Link to…” to attach it to an assignment, exam, class or task — the file is shared, never copied.</p> : (
            <div class="list">{uses.map(({ l, rec }) => (
              <div class="row">
                <span class="chip">{TYPE_LABEL[l.fromType as TableName]}</span>
                <button class="btn btn--quiet btn--sm grow" style={{ justifyContent: 'flex-start' }} onClick={() => routeFor(l.fromType, l.fromId)}>{rec?.title || rec?.name || 'Untitled'}</button>
                <Button size="sm" variant="quiet" iconOnly icon="x" label="Remove link" onClick={() => unlink(l.fromType, l.fromId, 'materials', m.id)} />
              </div>
            ))}</div>
          )}
        </div>
      </div>
      {linking && <LinkTargetPicker materialId={m.id} onClose={() => setLinking(false)} />}
    </Drawer>
  );
}

function CoverField({ m }: { m: Row }) {
  return (
    <div class="field span-2"><label>Cover image (optional)</label>
      <div class="hstack">
        {m.coverFileId && <FileImage id={m.coverFileId} style={{ width: 90, height: 64, objectFit: 'cover', borderRadius: 8 }} />}
        <label class="btn btn--sm">{m.coverFileId ? 'Replace' : 'Add a cover'}<input type="file" accept="image/*" class="sr-only" onChange={async (e) => {
          const f = (e.target as HTMLInputElement).files?.[0]; if (!f) return;
          try { const id = await storeFile(f); const old = m.coverFileId; await save('materials', { id: m.id, coverFileId: id }); await releaseFile(old); } catch (err) { errorToast(err); }
        }} /></label>
        <span class="xs muted">Shown in the grid, e.g. a screenshot of the first slide.</span>
      </div>
    </div>
  );
}

function LinkTargetPicker({ materialId, onClose }: { materialId: string; onClose: () => void }) {
  const [type, setType] = useState<TableName>('exams');
  const [q, setQ] = useState('');
  const rows = useLive(() => table(type).toArray(), [type]) || [];
  const existing = useLive(async () => new Set((await linkedFrom('materials', materialId)).filter((l) => l.fromType === type).map((l) => l.fromId)), [type, materialId]) || new Set();
  const label = (r: Row) => r.title || r.name || 'Untitled';
  const list = rows.filter((r) => (type !== 'tasks' || r.status !== 'done') && (!q || label(r).toLowerCase().includes(q.toLowerCase()))).sort((a, b) => label(a).localeCompare(label(b)));
  return (
    <Modal title="Link this material to…" onClose={onClose} actions={<Button variant="primary" onClick={onClose}>Done</Button>}>
      <div class="stack-sm">
        <Seg value={type} onChange={(v) => setType(v)} label="Type" options={[{ id: 'exams', label: 'Exam' }, { id: 'assignments', label: 'Assignment' }, { id: 'classes', label: 'Class' }, { id: 'tasks', label: 'Task' }]} />
        <SearchInput value={q} onInput={setQ} placeholder="Filter…" />
        <div class="list" style={{ maxHeight: 320, overflow: 'auto' }}>
          {!list.length && <p class="small muted">Nothing to link to yet.</p>}
          {list.map((r) => {
            const on = existing.has(r.id);
            return (
              <label class="row" style={{ cursor: 'pointer' }}>
                <input type="checkbox" class="tick" checked={on} onChange={() => (on ? unlink(type, r.id, 'materials', materialId) : link(type, r.id, 'materials', materialId))} />
                <span class="row__main"><span class="row__title">{label(r)}</span>{(r.due || r.date) && <span class="row__meta">{fmtDate(r.due || r.date)}</span>}</span>
              </label>
            );
          })}
        </div>
      </div>
    </Modal>
  );
}

function FolderModal({ folder, classes, folders, onClose }: { folder: Partial<Row>; classes: Row[]; folders: Row[]; onClose: () => void }) {
  const [name, setName] = useState(folder.name || '');
  const where = folder.parentId ? folderPath(folders, folder.parentId).join(' / ') : folder.classId ? classes.find((c) => c.id === folder.classId)?.name : 'top level';
  const submit = async () => { if (!name.trim()) return; await save('materialFolders', { ...folder, name: name.trim(), order: folder.order ?? folders.length }); onClose(); };
  return (
    <Modal title={folder.id ? 'Rename folder' : 'New folder'} onClose={onClose} actions={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!name.trim()} onClick={submit}>Save</Button></>}>
      {!folder.id && <p class="small muted">Inside: {where}</p>}
      <form onSubmit={(e) => { e.preventDefault(); submit(); }}><div class="field"><label for="mf-name">Folder name</label><input id="mf-name" class="input" value={name} onInput={(e) => setName((e.target as HTMLInputElement).value)} /></div></form>
    </Modal>
  );
}

function MoveDialog({ material, classes, folders, onClose }: { material: Row; classes: Row[]; folders: Row[]; onClose: () => void }) {
  const [classId, setClassId] = useState<string>(material.classId || '');
  const [folderId, setFolderId] = useState<string>(material.folderId || '');
  const opts = (parent: string | null, depth: number): { id: string; label: string }[] =>
    folders.filter((f) => (f.parentId || null) === parent && (parent ? true : (f.classId || '') === classId)).sort((a, b) => a.name.localeCompare(b.name))
      .flatMap((f) => [{ id: f.id, label: '— '.repeat(depth) + f.name }, ...opts(f.id, depth + 1)]);
  return (
    <Modal title={`Move “${material.name}”`} onClose={onClose} actions={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={async () => { await save('materials', { id: material.id, classId: classId || null, folderId: folderId || null }); toast('Moved'); onClose(); }}>Move</Button></>}>
      <div class="stack-sm">
        <div class="field"><label for="mv-class">Class</label><select id="mv-class" class="select" value={classId} onChange={(e) => { setClassId((e.target as HTMLSelectElement).value); setFolderId(''); }}><option value="">No class</option>{classes.map((c) => <option value={c.id}>{c.name}</option>)}</select></div>
        <div class="field"><label for="mv-folder">Folder</label><select id="mv-folder" class="select" value={folderId} onChange={(e) => setFolderId((e.target as HTMLSelectElement).value)}><option value="">Top level</option>{opts(null, 0).map((o) => <option value={o.id}>{o.label}</option>)}</select></div>
      </div>
    </Modal>
  );
}

/** Materials linked to a record (exam, assignment, class, task) with attach / remove. */
export function LinkedMaterials({ type, id, classId }: { type: TableName; id: string; classId?: string | null }) {
  const items = useLive(async () => {
    const ls = await linkedTo(type, id, 'materials');
    return ((await table('materials').bulkGet(ls.map((l) => l.toId))).filter(Boolean)) as Row[];
  }, [type, id]) || [];
  const [picking, setPicking] = useState(false);
  const [preview, setPreview] = useState<Row | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div style={{ marginTop: 22 }}>
      <div class="spread" style={{ marginBottom: 8 }}>
        <h4>Study materials</h4>
        <div class="hstack">
          <Button size="sm" icon="link" onClick={() => setPicking(true)}>Attach from library</Button>
          <label class="btn btn--sm">{busy ? 'Saving…' : 'Upload new'}<input type="file" multiple class="sr-only" onChange={async (e) => {
            const fs = [...((e.target as HTMLInputElement).files || [])]; (e.target as HTMLInputElement).value = '';
            if (!fs.length) return;
            setBusy(true);
            try {
              for (const f of fs) {
                const fileId = await storeFile(f);
                const m = await save('materials', { fileId, fileName: f.name, name: f.name.replace(/\.[^.]+$/, ''), kind: kindOf(f.name, f.type), size: f.size, classId: classId || null, folderId: null, tags: [], pinned: false, favorite: false });
                await link(type, id, 'materials', m.id);
              }
              toast('Saved to your library and attached');
            } catch (err) { errorToast(err, 'Upload failed'); }
            setBusy(false);
          }} /></label>
        </div>
      </div>
      {!items.length ? <p class="small muted">No materials attached. Files you attach are shared from the library, never duplicated.</p> : (
        <div class="list">{items.map((m) => (
          <div class="row">
            <KindBadge kind={m.kind} name={m.fileName} />
            <button class="btn btn--quiet btn--sm grow" style={{ justifyContent: 'flex-start', minWidth: 0 }} onClick={() => setPreview(m)}><span class="ellipsis">{m.name}</span></button>
            <Button size="sm" variant="quiet" iconOnly icon="download" label={`Download ${m.name}`} onClick={() => downloadMaterial(m)} />
            <Button size="sm" variant="quiet" iconOnly icon="external" label="Open in library" onClick={() => navigate('academic/materials', { open: m.id })} />
            <Button size="sm" variant="quiet" iconOnly icon="x" label="Detach" onClick={() => unlink(type, id, 'materials', m.id)} />
          </div>
        ))}</div>
      )}
      {picking && <MaterialPicker onClose={() => setPicking(false)} selected={items.map((m) => m.id)} classId={classId} onToggle={(mid, on) => (on ? link(type, id, 'materials', mid) : unlink(type, id, 'materials', mid))} />}
      {preview && (
        <Modal title={preview.name} wide onClose={() => setPreview(null)} actions={<Button icon="download" onClick={() => downloadMaterial(preview)}>Download</Button>}>
          <FilePreview fileId={preview.fileId} />
        </Modal>
      )}
    </div>
  );
}

function MaterialPicker({ onClose, selected, onToggle, classId }: { onClose: () => void; selected: string[]; onToggle: (id: string, on: boolean) => void; classId?: string | null }) {
  const [q, setQ] = useState('');
  const [onlyClass, setOnlyClass] = useState(!!classId);
  const mats = useLive(() => table('materials').toArray(), []) || [];
  const list = mats.filter((m) => (!onlyClass || m.classId === classId) && (!q || [m.name, ...(m.tags || [])].some((s) => s?.toLowerCase().includes(q.toLowerCase())))).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return (
    <Modal title="Attach from your library" onClose={onClose} actions={<Button variant="primary" onClick={onClose}>Done</Button>}>
      <div class="stack-sm">
        <div class="hstack"><SearchInput value={q} onInput={setQ} placeholder="Search materials" />{classId && <label class="check small"><input type="checkbox" checked={onlyClass} onChange={(e) => setOnlyClass((e.target as HTMLInputElement).checked)} />This class only</label>}</div>
        <div class="list" style={{ maxHeight: 360, overflow: 'auto' }}>
          {!list.length && <p class="small muted">No materials found. Upload files in Academic Center → Materials.</p>}
          {list.map((m) => {
            const on = selected.includes(m.id);
            return <label class="row" style={{ cursor: 'pointer' }}><input type="checkbox" class="tick" checked={on} onChange={() => onToggle(m.id, !on)} /><KindBadge kind={m.kind} name={m.fileName} /><span class="row__main"><span class="row__title">{m.name}</span></span></label>;
          })}
        </div>
      </div>
    </Modal>
  );
}
