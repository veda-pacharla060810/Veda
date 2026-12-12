import { useEffect, useState } from 'preact/hooks';
import { table, save, remove, type Row } from '../../data/db';
import { useLive } from '../../lib/hooks';
import { useRoute, navigate, setQuery } from '../../lib/router';
import { Button, Card, Empty, PageHead, Seg, Menu, confirmDialog, toast } from '../../components/ui';
import { RecordDrawer, type Field } from '../../components/Form';
import { FileImage } from '../../components/Files';
import { releaseFile } from '../../data/files';
import { goalProgress } from '../goals/progress';
import { fmtDate } from '../../domain/format';
import { moduleName } from '../../app/registry';

const PERIODS = [{ value: 'year', label: 'A calendar year' }, { value: 'multi', label: 'Several years' }, { value: 'long', label: 'Long-term' }, { value: 'lifetime', label: 'Lifetime' }, { value: 'custom', label: 'Custom period' }];
const boardFields: Field[] = [
  { key: 'title', label: 'Board title', type: 'text', required: true, span: 2 },
  { key: 'period', label: 'Covers', type: 'select', options: PERIODS, required: true },
  { key: 'year', label: 'Year', type: 'number', min: 1, max: 9999, show: (v) => v.period === 'year', required: true },
  { key: 'startYear', label: 'From year', type: 'number', min: 1, max: 9999, show: (v) => v.period === 'multi', required: true },
  { key: 'endYear', label: 'To year', type: 'number', min: 1, max: 9999, show: (v) => v.period === 'multi', required: true, validate: (v, a) => (a.period === 'multi' && v < a.startYear ? 'Must be after the start year.' : null) },
  { key: 'customLabel', label: 'Period label', type: 'text', show: (v) => v.period === 'custom', placeholder: 'e.g. University years, Summer 2028' },
  { key: 'categories', label: 'Categories (optional)', type: 'tags', placeholder: 'e.g. Health, Travel, Career' },
  { key: 'intro', label: 'Intention (optional)', type: 'textarea' },
];
const periodText = (b: Row) => b.period === 'year' ? String(b.year) : b.period === 'multi' ? `${b.startYear}–${b.endYear}` : b.period === 'custom' ? b.customLabel || 'Custom' : PERIODS.find((p) => p.value === b.period)?.label || '';

export default function Vision() {
  const r = useRoute();
  const boards = useLive(() => table('visionBoards').toArray(), []);
  const [show, setShow] = useState<'active' | 'archived'>('active');
  const [editing, setEditing] = useState<Partial<Row> | null>(null);
  const boardId = r.query.board;
  useEffect(() => { if (r.query.new && !boardId) { setEditing({ period: 'year', year: new Date().getFullYear() + (new Date().getMonth() >= 10 ? 1 : 0), categories: [] }); setQuery({ new: undefined }); } }, [r.query.new]);
  if (!boards) return null;
  const board = boards.find((b) => b.id === boardId);
  if (board) return <Board board={board} onEditBoard={() => setEditing(board)} editingBoard={editing} closeBoardEdit={() => setEditing(null)} />;
  const list = boards.filter((b) => (show === 'archived' ? b.archived : !b.archived)).sort((a, b) => (b.year || b.startYear || 0) - (a.year || a.startYear || 0) || b.createdAt.localeCompare(a.createdAt));
  return (
    <div>
      <PageHead title={moduleName('vision')} sub="Boards for a year, several years, or a lifetime.">
        <Button variant="primary" icon="plus" onClick={() => setEditing({ period: 'year', year: new Date().getFullYear(), categories: [] })}>New board</Button>
      </PageHead>
      <div class="toolbar"><Seg value={show} onChange={setShow} label="Show" options={[{ id: 'active', label: 'Boards' }, { id: 'archived', label: 'Archived' }]} /></div>
      {!list.length ? <Card><Empty icon="vision" title={show === 'archived' ? 'No archived boards' : 'No vision boards yet'} text={show === 'archived' ? undefined : 'Create a board and fill it with your own images, words, goals and milestones.'} action={show === 'active' && <Button variant="primary" onClick={() => setEditing({ period: 'year', year: new Date().getFullYear(), categories: [] })}>Create a board</Button>} /></Card> : (
        <div class="grid-auto" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))' }}>
          {list.map((b) => <BoardTile b={b} />)}
        </div>
      )}
      {editing && <RecordDrawer tableName="visionBoards" title={editing.id ? 'Edit board' : 'New vision board'} fields={boardFields} initial={editing} onClose={() => setEditing(null)} onSaved={(b) => !editing.id && navigate('vision', { board: b.id })} />}
    </div>
  );
}

function BoardTile({ b }: { b: Row }) {
  const cards = useLive(() => table('visionCards').where('boardId').equals(b.id).toArray(), [b.id]) || [];
  const cover = cards.find((c) => c.fileId);
  return (
    <Card class="clickable" style={{ padding: 0, overflow: 'hidden' }} onClick={() => navigate('vision', { board: b.id })}>
      {cover ? <FileImage id={cover.fileId} style={{ width: '100%', height: 150, objectFit: 'cover' }} /> : <div style={{ height: 150, background: 'linear-gradient(140deg, color-mix(in srgb, var(--sun) 60%, transparent), var(--blush))' }} />}
      <div style={{ padding: 'var(--pad)' }}>
        <div class="xs muted" style={{ textTransform: 'uppercase', letterSpacing: '.08em', fontWeight: 650 }}>{periodText(b)}</div>
        <h3 class="card__title" style={{ marginTop: 4 }}>{b.title}</h3>
        <div class="small muted" style={{ marginTop: 4 }}>{cards.length} card{cards.length === 1 ? '' : 's'}</div>
      </div>
    </Card>
  );
}

const cardFields = (cats: string[]): Field[] => [
  { key: 'kind', label: 'Card type', type: 'select', required: true, options: [{ value: 'image', label: 'Image' }, { value: 'text', label: 'Text' }, { value: 'goal', label: 'Goal' }, { value: 'milestone', label: 'Milestone' }, { value: 'quote', label: 'Quote' }] },
  { key: 'size', label: 'Size', type: 'select', required: true, options: [{ value: 'S', label: 'Small' }, { value: 'M', label: 'Medium' }, { value: 'L', label: 'Large' }, { value: 'W', label: 'Wide' }] },
  { key: 'fileId', label: 'Image', type: 'image', show: (v) => v.kind === 'image', required: true },
  { key: 'goalId', label: 'Goal', type: 'ref', refTable: 'goals', refLabel: 'title', show: (v) => v.kind === 'goal', hint: 'Shows the goal and its live progress.' },
  { key: 'title', label: 'Title', type: 'text', show: (v) => v.kind !== 'quote', required: false, span: 2 },
  { key: 'text', label: 'Text', type: 'textarea', show: (v) => v.kind !== 'goal' },
  { key: 'author', label: 'Attribution (optional)', type: 'text', show: (v) => v.kind === 'quote' },
  { key: 'date', label: 'Target date', type: 'date', show: (v) => v.kind === 'milestone' },
  { key: 'done', label: 'Achieved', type: 'check', show: (v) => v.kind === 'milestone' },
  { key: 'category', label: 'Category', type: 'select', options: cats.map((c) => ({ value: c, label: c })), show: () => cats.length > 0 },
  { key: 'color', label: 'Accent colour', type: 'color', show: (v) => v.kind !== 'image' },
];

function Board({ board, onEditBoard, editingBoard, closeBoardEdit }: { board: Row; onEditBoard: () => void; editingBoard: Partial<Row> | null; closeBoardEdit: () => void }) {
  const r = useRoute();
  const cards = useLive(() => table('visionCards').where('boardId').equals(board.id).sortBy('order'), [board.id]) || [];
  const goals = useLive(() => table('goals').toArray(), []) || [];
  const [editing, setEditing] = useState<Partial<Row> | null>(null);
  const [cat, setCat] = useState('');
  const [drag, setDrag] = useState<string | null>(null);
  useEffect(() => { if (r.query.new) { setEditing({ kind: 'text', size: 'M' }); setQuery({ new: undefined }); } }, [r.query.new]);
  const shown = cards.filter((c) => !cat || c.category === cat);
  const reorder = async (fromId: string, toId: string) => {
    const ids = cards.map((c) => c.id);
    const from = ids.indexOf(fromId), to = ids.indexOf(toId);
    ids.splice(to, 0, ids.splice(from, 1)[0]);
    await Promise.all(ids.map((id, i) => save('visionCards', { id, order: i })));
  };
  const move = (c: Row, dir: -1 | 1) => { const i = cards.indexOf(c), j = i + dir; if (j >= 0 && j < cards.length) reorder(c.id, cards[j].id); };
  return (
    <div>
      <PageHead title={board.title} sub={<>{periodText(board)}{board.archived ? ' · archived' : ''}{board.intro && <div style={{ marginTop: 6, fontStyle: 'italic' }} class="serif">{board.intro}</div>}</>}>
        <a class="btn" href="#/vision">All boards</a>
        <Menu label="Board options" items={[
          { label: 'Edit board', icon: 'edit', run: onEditBoard },
          { label: board.archived ? 'Unarchive' : 'Archive board', icon: 'archive', run: async () => { await save('visionBoards', { id: board.id, archived: !board.archived }); toast(board.archived ? 'Board restored' : 'Board archived'); } },
          { label: 'Delete board', icon: 'trash', danger: true, run: async () => {
            if (!(await confirmDialog({ title: `Delete “${board.title}”?`, message: `Its ${cards.length} card(s) and their images are permanently deleted.`, confirm: 'Delete', danger: true }))) return;
            for (const c of cards) { await remove('visionCards', c.id); await releaseFile(c.fileId); }
            await remove('visionBoards', board.id); navigate('vision');
          } },
        ]} />
        <Button variant="primary" icon="plus" onClick={() => setEditing({ kind: 'image', size: 'M', category: cat || undefined })}>Add card</Button>
      </PageHead>
      {!!(board.categories || []).length && <div class="hstack" style={{ gap: 6, marginBottom: 16 }}><button class="chip chip--btn" aria-pressed={!cat} onClick={() => setCat('')}>All</button>{board.categories.map((c: string) => <button class="chip chip--btn" aria-pressed={cat === c} onClick={() => setCat(c)}>{c}</button>)}</div>}
      {!shown.length ? <Card><Empty icon="vision" title="This board is empty" text="Add images, words, goals, milestones and quotes you've written or chosen. Drag cards to arrange them." action={<Button variant="primary" onClick={() => setEditing({ kind: 'image', size: 'M' })}>Add the first card</Button>} /></Card> : (
        <div class="vboard">
          {shown.map((c) => {
            const g = c.kind === 'goal' ? goals.find((x) => x.id === c.goalId) : null;
            const pr = g ? goalProgress(g) : null;
            return (
              <article class={`vcard size-${c.size || 'M'} vcard--${c.kind}`} draggable onDragStart={() => setDrag(c.id)} onDragOver={(e) => e.preventDefault()} onDrop={() => { if (drag && drag !== c.id) reorder(drag, c.id); setDrag(null); }}
                onClick={() => setEditing(c)} tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter') setEditing(c); if (e.key === 'ArrowLeft' && e.altKey) move(c, -1); if (e.key === 'ArrowRight' && e.altKey) move(c, 1); }}
                style={c.color && c.kind !== 'image' ? { borderTop: `4px solid ${c.color}` } : undefined} aria-label={`${c.kind} card${c.title ? ': ' + c.title : ''}`}>
                {c.kind === 'image' && c.fileId && <FileImage id={c.fileId} class="vcard__img" alt={c.title || ''} />}
                <span class="vcard__kind">{c.category || c.kind}</span>
                <div class="vcard__text">
                  {c.kind === 'quote' ? <><div>“{c.text}”</div>{c.author && <div class="small" style={{ fontStyle: 'normal', marginTop: 8, fontFamily: 'var(--font-sans)' }}>— {c.author}</div>}</>
                    : c.kind === 'goal' ? <>{<h3 class="card__title">{g?.title || c.title || 'Goal'}</h3>}{pr?.percent != null && <div class="bar" style={{ marginTop: 8 }}><i style={{ width: pr.percent + '%' }} /></div>}<div class="small muted" style={{ marginTop: 4 }}>{pr?.text || 'Choose a goal'}</div></>
                    : <>{c.title && <h3 class="card__title">{c.kind === 'milestone' && (c.done ? '✓ ' : '◇ ')}{c.title}</h3>}{c.text && <p class="small" style={{ marginTop: 4, whiteSpace: 'pre-wrap', opacity: 0.9 }}>{c.text}</p>}{c.kind === 'milestone' && c.date && <div class="xs muted">{fmtDate(c.date, { long: true })}</div>}</>}
                </div>
              </article>
            );
          })}
        </div>
      )}
      <p class="xs muted" style={{ marginTop: 12 }}>Drag cards to reorder (or focus a card and press Alt + ←/→). Change a card's size by opening it.</p>
      {editing && <RecordDrawer tableName="visionCards" title={editing.id ? 'Edit card' : 'Add card'} fields={cardFields(board.categories || [])} initial={{ boardId: board.id, order: cards.length, ...editing }} onClose={() => setEditing(null)}
        transform={(v) => ({ ...v, boardId: board.id })}
        beforeDelete={async (c) => { const ok = await confirmDialog({ title: 'Delete this card?', confirm: 'Delete', danger: true }); if (ok) setTimeout(() => releaseFile(c.fileId), 300); return ok; }} />}
      {editingBoard && <RecordDrawer tableName="visionBoards" title="Edit board" fields={boardFields} initial={editingBoard} onClose={closeBoardEdit} />}
    </div>
  );
}
