import { useEffect, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { table, type Row, type TableName } from '../data/db';
import { useLive } from '../lib/hooks';
import { useRoute, setQuery } from '../lib/router';
import { Button, Card, Empty, SearchInput } from './ui';
import { RecordDrawer, type Field } from './Form';

export interface Column { label: string; render: (r: Row) => ComponentChildren; hideSm?: boolean; align?: 'right' }

/** A searchable, filterable table of records with add/edit drawers. */
export function Collection({
  tableName, fields, columns, title, noun, filter, defaults, searchKeys, sort, statusOptions, emptyText, icon = 'list', children,
}: {
  tableName: TableName; fields: Field[]; columns: Column[]; title?: string; noun: string; filter?: (r: Row) => boolean; defaults?: Partial<Row>;
  searchKeys: string[]; sort?: (a: Row, b: Row) => number; statusOptions?: { value: string; label: string }[]; emptyText?: string; icon?: string;
  children?: (v: Record<string, any>) => ComponentChildren;
}) {
  const r = useRoute();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [editing, setEditing] = useState<Partial<Row> | null>(null);
  const rows = useLive(() => table(tableName).toArray(), [tableName]) || [];
  useEffect(() => {
    if (r.query.new) { setEditing({ ...defaults }); setQuery({ new: undefined }); }
    if (r.query.open) table(tableName).get(r.query.open).then((x) => { if (x && (!filter || filter(x))) { setEditing(x); setQuery({ open: undefined }); } });
  }, [r.query.new, r.query.open]);
  const list = rows.filter((x) => (!filter || filter(x)) && (!status || x.status === status) && (!q || searchKeys.some((k) => String(x[k] ?? '').toLowerCase().includes(q.toLowerCase())))).sort(sort || ((a, b) => b.createdAt.localeCompare(a.createdAt)));
  return (
    <div>
      <div class="toolbar">
        <SearchInput value={q} onInput={setQ} placeholder={`Search ${title?.toLowerCase() || noun + 's'}`} />
        {statusOptions && <select class="select" style={{ width: 'auto' }} aria-label="Status" value={status} onChange={(e) => setStatus((e.target as HTMLSelectElement).value)}><option value="">Any status</option>{statusOptions.map((s) => <option value={s.value}>{s.label}</option>)}</select>}
        <span class="grow" />
        <Button variant="primary" icon="plus" onClick={() => setEditing({ ...defaults })}>Add {noun}</Button>
      </div>
      <Card>
        {!list.length ? <Empty icon={icon} title={rows.filter((x) => !filter || filter(x)).length ? `No ${noun}s match` : `No ${noun}s yet`} text={emptyText} action={<Button variant="primary" onClick={() => setEditing({ ...defaults })}>Add {noun}</Button>} /> : (
          <div class="table-wrap">
            <table class="tbl">
              <thead><tr>{columns.map((c) => <th class={c.hideSm ? 'hide-sm' : ''} style={{ textAlign: c.align }}>{c.label}</th>)}</tr></thead>
              <tbody>{list.map((x) => (
                <tr class="clickable" tabIndex={0} onClick={() => setEditing(x)} onKeyDown={(e) => e.key === 'Enter' && setEditing(x)}>
                  {columns.map((c) => <td class={c.hideSm ? 'hide-sm' : ''} style={{ textAlign: c.align }}>{c.render(x)}</td>)}
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </Card>
      {editing && <RecordDrawer tableName={tableName} title={`${editing.id ? 'Edit' : 'Add'} ${noun}`} fields={fields} initial={editing} onClose={() => setEditing(null)} wide>{children}</RecordDrawer>}
    </div>
  );
}

export const Status = ({ value, options }: { value?: string; options: { value: string; label: string }[] }) =>
  value ? <span class={`status status--${value}`}>{options.find((o) => o.value === value)?.label || value}</span> : <span class="muted">—</span>;
