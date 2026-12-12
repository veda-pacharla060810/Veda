import type { ComponentChildren } from 'preact';
import { useState, useMemo } from 'preact/hooks';
import { save, remove, table, type Row, type TableName } from '../data/db';
import { storeFile, shrinkImage, StorageFullError } from '../data/files';
import { isValidKey, WEEKDAYS, todayKey } from '../domain/dates';
import type { Repeat } from '../domain/recurrence';
import { useLive } from '../lib/hooks';
import { Button, Drawer, confirmDialog, errorToast, toast } from './ui';
import { FileThumb } from './Files';
import { toMinor, fromMinor } from '../domain/money';

export type FieldType =
  | 'text' | 'textarea' | 'markdown' | 'number' | 'date' | 'time' | 'select' | 'color' | 'check'
  | 'tags' | 'money' | 'repeat' | 'ref' | 'refs' | 'image' | 'images' | 'lines' | 'custom';

export interface Field {
  key: string;
  label: string;
  type: FieldType;
  required?: boolean;
  placeholder?: string;
  hint?: string;
  options?: { value: string; label: string }[];
  refTable?: TableName;
  refLabel?: string;              // property used for the label
  refFilter?: (r: Row) => boolean;
  min?: number; max?: number; step?: number;
  span?: 1 | 2;
  show?: (v: Record<string, any>) => boolean;
  validate?: (value: any, all: Record<string, any>) => string | null;
  render?: (value: any, set: (v: any) => void, all: Record<string, any>, setAll: (p: Record<string, any>) => void) => ComponentChildren;
}

export const COLORS = ['#C98B95', '#9E5463', '#D8A887', '#B07B30', '#A9B99A', '#5F8A6B', '#8FB3B0', '#6F8FAF', '#3F5F7F', '#A391C1', '#8C7A6B', '#5E5258'];

export function validateFields(fields: Field[], v: Record<string, any>): Record<string, string> {
  const errs: Record<string, string> = {};
  for (const f of fields) {
    if (f.show && !f.show(v)) continue;
    const val = v[f.key];
    const empty = val == null || val === '' || (Array.isArray(val) && !val.length) || (f.type === 'money' && isNaN(val));
    if (f.required && empty) errs[f.key] = `${f.label} is required.`;
    else if (!empty && f.type === 'date' && !isValidKey(val)) errs[f.key] = 'Enter a valid date.';
    else if (!empty && f.type === 'number' && (isNaN(Number(val)) || (f.min != null && Number(val) < f.min) || (f.max != null && Number(val) > f.max)))
      errs[f.key] = `Enter a number${f.min != null ? ` from ${f.min}` : ''}${f.max != null ? ` to ${f.max}` : ''}.`;
    else if (!empty && f.type === 'money' && Number(val) < 0) errs[f.key] = 'Amount cannot be negative.';
    const custom = f.validate?.(val, v);
    if (custom) errs[f.key] = custom;
  }
  return errs;
}

export function FormFields({ fields, value, onChange, errors = {} }: { fields: Field[]; value: Record<string, any>; onChange: (patch: Record<string, any>) => void; errors?: Record<string, string> }) {
  return (
    <div class="form-grid">
      {fields.filter((f) => !f.show || f.show(value)).map((f) => (
        <FieldInput field={f} value={value[f.key]} all={value} onChange={onChange} error={errors[f.key]} />
      ))}
    </div>
  );
}

function FieldInput({ field: f, value, all, onChange, error }: { field: Field; value: any; all: Record<string, any>; onChange: (p: Record<string, any>) => void; error?: string }) {
  const id = 'f-' + f.key;
  const set = (v: any) => onChange({ [f.key]: v });
  const wide = f.span === 2 || ['textarea', 'markdown', 'tags', 'repeat', 'images', 'lines', 'refs', 'custom'].includes(f.type);
  const common = { id, 'aria-invalid': error ? 'true' : undefined, 'aria-describedby': error ? id + '-err' : f.hint ? id + '-hint' : undefined } as any;
  let input: ComponentChildren;
  switch (f.type) {
    case 'textarea':
    case 'markdown':
      input = <textarea class={'textarea' + (f.type === 'markdown' ? ' textarea--tall' : '')} {...common} value={value || ''} placeholder={f.placeholder} onInput={(e) => set((e.target as HTMLTextAreaElement).value)} />;
      break;
    case 'number':
      input = <input class="input" type="number" inputMode="decimal" {...common} value={value ?? ''} min={f.min} max={f.max} step={f.step ?? 'any'} placeholder={f.placeholder} onInput={(e) => { const s = (e.target as HTMLInputElement).value; set(s === '' ? null : Number(s)); }} />;
      break;
    case 'money':
      input = <input class="input num" type="number" inputMode="decimal" step="0.01" min="0" {...common} value={value == null || isNaN(value) ? '' : fromMinor(value)} placeholder="0.00" onInput={(e) => set(toMinor((e.target as HTMLInputElement).value))} />;
      break;
    case 'date':
      input = <input class="input" type="date" {...common} value={value || ''} onInput={(e) => set((e.target as HTMLInputElement).value || null)} />;
      break;
    case 'time':
      input = <input class="input" type="time" {...common} value={value || ''} onInput={(e) => set((e.target as HTMLInputElement).value || null)} />;
      break;
    case 'select':
      input = (
        <select class="select" {...common} value={value ?? ''} onChange={(e) => set((e.target as HTMLSelectElement).value || null)}>
          {!f.required && <option value="">—</option>}
          {f.required && value == null && <option value="">Choose…</option>}
          {f.options?.map((o) => <option value={o.value}>{o.label}</option>)}
        </select>
      );
      break;
    case 'color':
      input = <ColorPicker value={value} onChange={set} />;
      break;
    case 'check':
      return <label class="check" style={{ alignSelf: 'end', minHeight: 40 }}><input type="checkbox" checked={!!value} onChange={(e) => set((e.target as HTMLInputElement).checked)} />{f.label}</label>;
    case 'tags':
      input = <TagInput value={value || []} onChange={set} id={id} placeholder={f.placeholder} />;
      break;
    case 'repeat':
      input = <RepeatEditor value={value} onChange={set} startDate={all.date || all.due || todayKey()} />;
      break;
    case 'ref':
      input = <RefSelect field={f} value={value} onChange={set} common={common} />;
      break;
    case 'refs':
      input = <RefMulti field={f} value={value || []} onChange={set} />;
      break;
    case 'image':
      input = <ImageField value={value} onChange={set} />;
      break;
    case 'images':
      input = <ImagesField value={value || []} onChange={set} />;
      break;
    case 'lines':
      input = <LinesField value={value || []} onChange={set} placeholder={f.placeholder} />;
      break;
    case 'custom':
      input = f.render?.(value, set, all, onChange);
      break;
    default:
      input = <input class="input" type="text" {...common} value={value || ''} placeholder={f.placeholder} onInput={(e) => set((e.target as HTMLInputElement).value)} />;
  }
  return (
    <div class={'field' + (wide ? ' span-2' : '')}>
      <label for={id}>{f.label}{f.required && <span aria-hidden="true" class="muted"> *</span>}</label>
      {input}
      {f.hint && !error && <span class="hint" id={id + '-hint'}>{f.hint}</span>}
      {error && <span class="err" id={id + '-err'} role="alert">{error}</span>}
    </div>
  );
}

export function ColorPicker({ value, onChange }: { value?: string; onChange: (v: string) => void }) {
  return (
    <div class="hstack" style={{ gap: 6 }}>
      {COLORS.map((c) => (
        <button type="button" aria-label={`Colour ${c}`} aria-pressed={value === c} onClick={() => onChange(c)}
          style={{ width: 26, height: 26, borderRadius: '50%', background: c, border: value === c ? '2px solid var(--ink)' : '2px solid transparent', cursor: 'pointer', outlineOffset: 2 }} />
      ))}
      <input type="color" class="input" aria-label="Custom colour" value={value || '#C98B95'} onInput={(e) => onChange((e.target as HTMLInputElement).value)} style={{ width: 40, height: 30 }} />
    </div>
  );
}

export function TagInput({ value, onChange, id, placeholder }: { value: string[]; onChange: (v: string[]) => void; id?: string; placeholder?: string }) {
  const [draft, setDraft] = useState('');
  const add = () => {
    const parts = draft.split(',').map((s) => s.trim()).filter(Boolean);
    if (parts.length) onChange([...new Set([...value, ...parts])]);
    setDraft('');
  };
  return (
    <div class="input" style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', height: 'auto', minHeight: 40 }}>
      {value.map((t) => <span class="chip">{t}<button type="button" class="x" aria-label={`Remove ${t}`} onClick={() => onChange(value.filter((x) => x !== t))}>×</button></span>)}
      <input id={id} value={draft} placeholder={value.length ? '' : placeholder || 'Type and press Enter'} style={{ border: 0, outline: 0, background: 'transparent', flex: 1, minWidth: 120 }}
        onInput={(e) => setDraft((e.target as HTMLInputElement).value)}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(); } else if (e.key === 'Backspace' && !draft && value.length) onChange(value.slice(0, -1)); }}
        onBlur={add} />
    </div>
  );
}

export function RepeatEditor({ value, onChange, startDate }: { value?: Repeat | null; onChange: (v: Repeat | null) => void; startDate: string }) {
  const r = value;
  const days = [0, 1, 2, 3, 4, 5, 6];
  const endMode = r?.until ? 'until' : r?.count ? 'count' : 'never';
  return (
    <div class="stack-sm">
      <div class="hstack">
        <select class="select" style={{ maxWidth: 200 }} aria-label="Repeat" value={r?.freq || ''} onChange={(e) => {
          const f = (e.target as HTMLSelectElement).value as Repeat['freq'];
          onChange(f ? { freq: f, interval: 1, byWeekday: f === 'weekly' ? [new Date(startDate + 'T00:00').getDay()] : undefined } : null);
        }}>
          <option value="">Does not repeat</option>
          <option value="daily">Daily</option>
          <option value="weekly">Weekly</option>
          <option value="monthly">Monthly</option>
          <option value="yearly">Yearly</option>
        </select>
        {r && <>
          <span class="small muted">every</span>
          <input class="input" type="number" min={1} max={99} aria-label="Interval" style={{ width: 70 }} value={r.interval || 1} onInput={(e) => onChange({ ...r, interval: Math.max(1, Number((e.target as HTMLInputElement).value) || 1) })} />
          <span class="small muted">{r.freq === 'daily' ? 'day(s)' : r.freq === 'weekly' ? 'week(s)' : r.freq === 'monthly' ? 'month(s)' : 'year(s)'}</span>
        </>}
      </div>
      {r?.freq === 'weekly' && (
        <div class="hstack" style={{ gap: 4 }} role="group" aria-label="Days of week">
          {days.map((d) => (
            <button type="button" class="chip chip--btn" aria-pressed={(r.byWeekday || []).includes(d)}
              onClick={() => { const s = new Set(r.byWeekday || []); s.has(d) ? s.delete(d) : s.add(d); onChange({ ...r, byWeekday: [...s].sort() }); }}>
              {WEEKDAYS[d].slice(0, 3)}
            </button>
          ))}
        </div>
      )}
      {r?.freq === 'monthly' && (
        <select class="select" style={{ maxWidth: 280 }} aria-label="Monthly mode" value={r.monthlyMode || 'date'} onChange={(e) => onChange({ ...r, monthlyMode: (e.target as HTMLSelectElement).value as any })}>
          <option value="date">On the same date each month</option>
          <option value="weekday">On the same weekday (e.g. 2nd Tuesday)</option>
        </select>
      )}
      {r && (
        <div class="hstack">
          <select class="select" style={{ maxWidth: 160 }} aria-label="Ends" value={endMode} onChange={(e) => {
            const m = (e.target as HTMLSelectElement).value;
            onChange({ ...r, until: m === 'until' ? startDate : undefined, count: m === 'count' ? 10 : undefined });
          }}>
            <option value="never">Never ends</option><option value="until">Ends on date</option><option value="count">Ends after</option>
          </select>
          {endMode === 'until' && <input class="input" type="date" aria-label="End date" style={{ maxWidth: 180 }} value={r.until} onInput={(e) => onChange({ ...r, until: (e.target as HTMLInputElement).value })} />}
          {endMode === 'count' && <><input class="input" type="number" min={1} aria-label="Occurrences" style={{ width: 80 }} value={r.count} onInput={(e) => onChange({ ...r, count: Math.max(1, Number((e.target as HTMLInputElement).value) || 1) })} /><span class="small muted">times</span></>}
        </div>
      )}
    </div>
  );
}

function RefSelect({ field: f, value, onChange, common }: { field: Field; value: any; onChange: (v: any) => void; common: any }) {
  const rows = useLive(() => table(f.refTable!).toArray(), [f.refTable]) || [];
  const opts = rows.filter((r) => (f.refFilter ? f.refFilter(r) || r.id === value : true));
  return (
    <select class="select" {...common} value={value || ''} onChange={(e) => onChange((e.target as HTMLSelectElement).value || null)}>
      <option value="">{f.required ? 'Choose…' : '— none —'}</option>
      {opts.map((r) => <option value={r.id}>{r[f.refLabel || 'title'] || r.name || r.title || 'Untitled'}</option>)}
    </select>
  );
}

function RefMulti({ field: f, value, onChange }: { field: Field; value: string[]; onChange: (v: string[]) => void }) {
  const rows = useLive(() => table(f.refTable!).toArray(), [f.refTable]) || [];
  const opts = rows.filter((r) => (f.refFilter ? f.refFilter(r) || value.includes(r.id) : true));
  if (!opts.length) return <span class="small muted">Nothing to choose from yet.</span>;
  return (
    <div class="hstack" style={{ gap: 6 }}>
      {opts.map((r) => {
        const on = value.includes(r.id);
        return <button type="button" class="chip chip--btn" aria-pressed={on} onClick={() => onChange(on ? value.filter((x) => x !== r.id) : [...value, r.id])}>{r[f.refLabel || 'name'] || r.title || 'Untitled'}</button>;
      })}
    </div>
  );
}

function ImageField({ value, onChange }: { value?: string; onChange: (v: string | null) => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <div class="hstack">
      {value && <FileThumb id={value} size={72} />}
      <label class="btn btn--sm">
        {busy ? 'Saving…' : value ? 'Replace image' : 'Choose image'}
        <input type="file" accept="image/*" class="sr-only" onChange={async (e) => {
          const file = (e.target as HTMLInputElement).files?.[0];
          if (!file) return;
          setBusy(true);
          try { onChange(await storeFile(await shrinkImage(file))); } catch (err) { errorToast(err, 'Could not save image'); } finally { setBusy(false); }
        }} />
      </label>
      {value && <Button size="sm" variant="quiet" onClick={() => onChange(null)}>Remove</Button>}
    </div>
  );
}

function ImagesField({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <div class="stack-sm">
      {!!value.length && (
        <div class="hstack">
          {value.map((id) => (
            <div style={{ position: 'relative' }}>
              <FileThumb id={id} size={84} />
              <button type="button" class="chip" aria-label="Remove photo" style={{ position: 'absolute', top: 4, right: 4, padding: '0 6px' }} onClick={() => onChange(value.filter((x) => x !== id))}>×</button>
            </div>
          ))}
        </div>
      )}
      <label class="btn btn--sm" style={{ alignSelf: 'flex-start' }}>
        {busy ? 'Saving…' : 'Add photos'}
        <input type="file" accept="image/*" multiple class="sr-only" onChange={async (e) => {
          const files = [...((e.target as HTMLInputElement).files || [])];
          if (!files.length) return;
          setBusy(true);
          const ids: string[] = [];
          try { for (const f of files) ids.push(await storeFile(await shrinkImage(f))); } catch (err) { errorToast(err, 'Could not save photo'); }
          onChange([...value, ...ids]);
          setBusy(false);
        }} />
      </label>
    </div>
  );
}

function LinesField({ value, onChange, placeholder }: { value: { text: string; done?: boolean }[]; onChange: (v: any[]) => void; placeholder?: string }) {
  const [draft, setDraft] = useState('');
  return (
    <div class="stack-sm">
      {value.map((l, i) => (
        <div class="hstack" style={{ flexWrap: 'nowrap' }}>
          <input type="checkbox" class="tick" aria-label="Done" checked={!!l.done} onChange={(e) => onChange(value.map((x, j) => (j === i ? { ...x, done: (e.target as HTMLInputElement).checked } : x)))} />
          <input class="input" value={l.text} aria-label={`Item ${i + 1}`} onInput={(e) => onChange(value.map((x, j) => (j === i ? { ...x, text: (e.target as HTMLInputElement).value } : x)))} />
          <Button size="sm" variant="quiet" iconOnly icon="x" label="Remove item" onClick={() => onChange(value.filter((_, j) => j !== i))} />
        </div>
      ))}
      <div class="hstack" style={{ flexWrap: 'nowrap' }}>
        <input class="input" value={draft} placeholder={placeholder || 'Add an item and press Enter'} onInput={(e) => setDraft((e.target as HTMLInputElement).value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && draft.trim()) { e.preventDefault(); onChange([...value, { text: draft.trim(), done: false }]); setDraft(''); } }} />
        <Button size="sm" icon="plus" iconOnly label="Add item" onClick={() => { if (draft.trim()) { onChange([...value, { text: draft.trim(), done: false }]); setDraft(''); } }} />
      </div>
    </div>
  );
}

/** Generic add/edit drawer for any table. */
export function RecordDrawer({
  tableName, title, fields, initial, onClose, onSaved, children, deleteLabel = 'Delete', beforeDelete, transform, wide, extraFoot,
}: {
  tableName: TableName; title: string; fields: Field[]; initial: Partial<Row>; onClose: () => void; onSaved?: (r: Row) => void;
  children?: (value: Record<string, any>) => ComponentChildren; deleteLabel?: string; beforeDelete?: (r: Partial<Row>) => Promise<boolean>;
  transform?: (v: Record<string, any>) => Record<string, any>; wide?: boolean; extraFoot?: ComponentChildren;
}) {
  const [value, setValue] = useState<Record<string, any>>({ ...initial });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const isNew = !initial.id;
  const submit = async (e?: Event) => {
    e?.preventDefault();
    const errs = validateFields(fields, value);
    setErrors(errs);
    if (Object.keys(errs).length) {
      toast('Please fix the highlighted fields.', { kind: 'error', ms: 3000 });
      return;
    }
    setBusy(true);
    try {
      const rec = await save(tableName, transform ? transform(value) : value);
      toast(isNew ? 'Saved' : 'Changes saved');
      onSaved?.(rec);
      onClose();
    } catch (err) {
      errorToast(err instanceof StorageFullError ? err : err, 'Could not save');
    } finally {
      setBusy(false);
    }
  };
  const del = async () => {
    if (beforeDelete && !(await beforeDelete(initial))) return;
    if (!beforeDelete && !(await confirmDialog({ title: `Delete “${initial.title || initial.name || 'this item'}”?`, message: 'This cannot be undone.', confirm: deleteLabel, danger: true }))) return;
    await remove(tableName, initial.id!);
    toast('Deleted');
    onClose();
  };
  return (
    <Drawer title={title} onClose={onClose} wide={wide} foot={<>
      <div class="hstack">{!isNew && <Button variant="danger" icon="trash" onClick={del}>{deleteLabel}</Button>}{extraFoot}</div>
      <div class="hstack"><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={busy} onClick={() => submit()}>{busy ? 'Saving…' : isNew ? 'Create' : 'Save'}</Button></div>
    </>}>
      <form onSubmit={submit} noValidate>
        <FormFields fields={fields} value={value} errors={errors} onChange={(p) => setValue((v) => ({ ...v, ...p }))} />
        {children?.(value)}
        <button type="submit" class="sr-only" tabIndex={-1}>Save</button>
      </form>
    </Drawer>
  );
}

/** Options for a select field from user categories in a scope. */
export function useCategoryOptions(scope: string) {
  const cats = useLive(() => table('categories').where('scope').equals(scope).toArray(), [scope]) || [];
  return useMemo(() => cats.sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.name.localeCompare(b.name)).map((c) => ({ value: c.id, label: c.name, color: c.color })), [cats]);
}
