import { useState } from 'preact/hooks';
import { table, save, remove, kvGet, kvSet, uid, type Row } from '../../data/db';
import { useLive } from '../../lib/hooks';
import { Button, Card, Empty, Modal, Seg, Menu, confirmDialog, toast } from '../../components/ui';
import { RecordDrawer, type Field } from '../../components/Form';
import { PRESET_SCALES, computeGpa, classPercent, pointsFor, bandFor, round, type GradeScale } from '../../domain/gpa';

const useScales = () => useLive(() => kvGet<GradeScale[]>('gradeScales', []), []) || [];

export function Grades() {
  const [tab, setTab] = useState<'gpa' | 'class' | 'scales'>('gpa');
  const scales = useScales();
  return (
    <div>
      <div class="toolbar"><Seg value={tab} onChange={setTab} label="Grades section" options={[{ id: 'gpa', label: 'GPA calculator' }, { id: 'class', label: 'Class grade calculator' }, { id: 'scales', label: 'Grading scales' }]} /></div>
      {!scales.length && tab !== 'scales' ? (
        <Card><Empty icon="academic" title="First, set up your grading scale" text="Schools grade differently. Add the scale your institution uses — start from a common one and adjust it, or build your own." action={<Button variant="primary" onClick={() => setTab('scales')}>Set up a grading scale</Button>} /></Card>
      ) : tab === 'gpa' ? <Gpa scales={scales} /> : tab === 'class' ? <ClassCalc scales={scales} /> : <Scales scales={scales} />}
    </div>
  );
}

/* ───────── Grading scales ───────── */
function Scales({ scales }: { scales: GradeScale[] }) {
  const [edit, setEdit] = useState<GradeScale | null>(null);
  const persist = (list: GradeScale[]) => kvSet('gradeScales', list);
  return (
    <div class="stack">
      <Card title="Your grading scales" actions={<Menu label="Add a scale" icon="plus" items={[
        ...PRESET_SCALES.map((p) => ({ label: `Start from: ${p.name}`, run: () => setEdit({ ...p, bands: p.bands.map((b) => ({ ...b })), id: uid() }) })),
        { label: 'Blank custom scale', run: () => setEdit({ id: uid(), name: 'My scale', max: 4, bands: [{ label: 'A', minPercent: 90, points: 4 }] }) },
      ]} />}>
        {!scales.length ? <p class="small muted">No scales yet. Use the + button to start from a common scale (4.0, 5.0, percentage) and adjust it to match your school exactly.</p> : (
          <div class="list">{scales.map((s) => (
            <div class="row row--click" onClick={() => setEdit({ ...s, bands: s.bands.map((b) => ({ ...b })) })}>
              <div class="row__main"><div class="row__title">{s.name}</div><div class="row__meta">Max {s.max} · {s.bands.length ? s.bands.map((b) => `${b.label} ≥${b.minPercent}%→${b.points}`).slice(0, 5).join(', ') + (s.bands.length > 5 ? '…' : '') : 'percentages only'}</div></div>
            </div>
          ))}</div>
        )}
      </Card>
      {edit && (
        <Modal title="Edit grading scale" wide onClose={() => setEdit(null)} actions={<>
          {scales.some((s) => s.id === edit.id) && <Button variant="danger" onClick={async () => { if (await confirmDialog({ title: `Delete “${edit.name}”?`, message: 'Course grades that use it will show no points until you choose another scale.', confirm: 'Delete', danger: true })) { await persist(scales.filter((s) => s.id !== edit.id)); setEdit(null); } }}>Delete</Button>}
          <Button onClick={() => setEdit(null)}>Cancel</Button>
          <Button variant="primary" onClick={async () => {
            if (!edit.name.trim()) return toast('Give the scale a name.', { kind: 'error' });
            const labels = edit.bands.map((b) => b.label.trim().toLowerCase());
            if (labels.some((l) => !l) || new Set(labels).size !== labels.length) return toast('Each band needs a unique label.', { kind: 'error' });
            const exists = scales.some((s) => s.id === edit.id);
            await persist(exists ? scales.map((s) => (s.id === edit.id ? edit : s)) : [...scales, edit]);
            toast('Scale saved'); setEdit(null);
          }}>Save scale</Button>
        </>}>
          <div class="form-grid">
            <div class="field"><label for="sc-name">Name</label><input id="sc-name" class="input" value={edit.name} onInput={(e) => setEdit({ ...edit, name: (e.target as HTMLInputElement).value })} /></div>
            <div class="field"><label for="sc-max">Maximum points (e.g. 4, 5, 10)</label><input id="sc-max" class="input" type="number" min={0} step="any" value={edit.max} onInput={(e) => setEdit({ ...edit, max: Number((e.target as HTMLInputElement).value) })} /></div>
          </div>
          <div class="table-wrap" style={{ marginTop: 16 }}>
            <table class="tbl">
              <thead><tr><th>Letter / label</th><th>Minimum %</th><th>Points</th><th /></tr></thead>
              <tbody>{edit.bands.map((b, i) => (
                <tr>
                  <td><input class="input" aria-label="Label" value={b.label} onInput={(e) => setEdit({ ...edit, bands: edit.bands.map((x, j) => (j === i ? { ...x, label: (e.target as HTMLInputElement).value } : x)) })} /></td>
                  <td><input class="input num" type="number" step="any" aria-label="Minimum percent" value={b.minPercent} onInput={(e) => setEdit({ ...edit, bands: edit.bands.map((x, j) => (j === i ? { ...x, minPercent: Number((e.target as HTMLInputElement).value) } : x)) })} /></td>
                  <td><input class="input num" type="number" step="any" aria-label="Points" value={b.points} onInput={(e) => setEdit({ ...edit, bands: edit.bands.map((x, j) => (j === i ? { ...x, points: Number((e.target as HTMLInputElement).value) } : x)) })} /></td>
                  <td><Button size="sm" variant="quiet" iconOnly icon="x" label="Remove band" onClick={() => setEdit({ ...edit, bands: edit.bands.filter((_, j) => j !== i) })} /></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          <Button size="sm" icon="plus" style={{ marginTop: 10 }} onClick={() => setEdit({ ...edit, bands: [...edit.bands, { label: '', minPercent: 0, points: 0 }] })}>Add band</Button>
          <p class="xs muted" style={{ marginTop: 10 }}>A percentage maps to the band with the highest minimum it reaches. Leave the band list empty to record plain percentages.</p>
        </Modal>
      )}
    </div>
  );
}

/* ───────── GPA ───────── */
function Gpa({ scales }: { scales: GradeScale[] }) {
  const [editing, setEditing] = useState<Partial<Row> | null>(null);
  const [termFilter, setTermFilter] = useState('');
  const grades = useLive(() => table('courseGrades').toArray(), []) || [];
  const classes = useLive(() => table('classes').toArray(), []) || [];
  const terms = useLive(() => table('terms').toArray(), []) || [];
  const scaleOf = (id: string) => scales.find((s) => s.id === id) || scales[0];
  const name = (g: Row) => classes.find((c) => c.id === g.classId)?.name || g.name || 'Course';
  const toCourse = (g: Row) => ({ name: name(g), credits: Number(g.credits) || 0, points: pointsFor(scaleOf(g.scaleId), { percent: g.percent, letter: g.letter }), bonus: Number(g.bonus) || 0 });
  const shown = grades.filter((g) => !termFilter || g.termId === termFilter);
  const result = computeGpa(shown.map(toCourse));
  const all = computeGpa(grades.map(toCourse));
  const fields: Field[] = [
    { key: 'classId', label: 'Class', type: 'ref', refTable: 'classes', refLabel: 'name' },
    { key: 'name', label: 'Or a course name', type: 'text', show: (v) => !v.classId, required: true },
    { key: 'termId', label: 'Term', type: 'ref', refTable: 'terms', refLabel: 'name' },
    { key: 'scaleId', label: 'Grading scale', type: 'select', required: true, options: scales.map((s) => ({ value: s.id, label: s.name })) },
    { key: 'percent', label: 'Percentage (if graded in %)', type: 'number', min: 0, max: 200 },
    { key: 'letter', label: 'Or letter/label', type: 'text', placeholder: 'e.g. A-', validate: (v, a) => (!v && (a.percent == null || a.percent === '') ? 'Enter a percentage or a letter.' : v && !(scaleOf(a.scaleId)?.bands || []).some((b) => b.label.toLowerCase() === String(v).toLowerCase()) ? 'That label is not in the chosen scale.' : null) },
    { key: 'credits', label: 'Credits / units', type: 'number', min: 0, required: true, hint: 'Use 1 for every course if your school does not use credits.' },
    { key: 'bonus', label: 'Weighted bonus points', type: 'number', min: 0, step: 0.1, hint: 'e.g. 0.5 for honours, 1 for AP/IB — only counts in weighted GPA. Leave 0 if not used.' },
  ];
  return (
    <div class="stack">
      <div class="grid-3">
        <Card><div class="stat"><span class="stat__value">{result.unweighted != null ? round(result.unweighted) : '—'}</span><span class="stat__label">Unweighted GPA{termFilter ? ' (this term)' : ''}</span></div></Card>
        <Card><div class="stat"><span class="stat__value">{result.weighted != null ? round(result.weighted) : '—'}</span><span class="stat__label">Weighted GPA{termFilter ? ' (this term)' : ''}</span></div></Card>
        <Card><div class="stat"><span class="stat__value">{all.unweighted != null ? round(all.unweighted) : '—'}</span><span class="stat__label">Cumulative unweighted · {round(all.credits)} credits</span></div></Card>
      </div>
      <Card title="Course grades" actions={<>
        <select class="select" style={{ width: 'auto', minHeight: 32, height: 32 }} aria-label="Term" value={termFilter} onChange={(e) => setTermFilter((e.target as HTMLSelectElement).value)}><option value="">All terms</option>{terms.map((t) => <option value={t.id}>{t.name}</option>)}</select>
        <Button size="sm" variant="primary" icon="plus" onClick={() => setEditing({ scaleId: scales[0]?.id, credits: 1, bonus: 0, termId: termFilter || null })}>Add grade</Button>
      </>}>
        {!shown.length ? <Empty small title="No course grades yet" text="Add a final or current grade for each course to calculate your GPA." /> : (
          <div class="table-wrap"><table class="tbl">
            <thead><tr><th>Course</th><th>Grade</th><th>Points</th><th>Credits</th><th class="hide-sm">Bonus</th><th class="hide-sm">Term</th></tr></thead>
            <tbody>{shown.map((g) => { const c = toCourse(g); return (
              <tr class="clickable" onClick={() => setEditing(g)}><td>{c.name}</td><td>{g.letter || (g.percent != null ? `${g.percent}%` : '—')}{g.percent != null && !g.letter && bandFor(scaleOf(g.scaleId), g.percent) ? ` (${bandFor(scaleOf(g.scaleId), g.percent)!.label})` : ''}</td><td class="num">{c.points ?? '—'}</td><td class="num">{c.credits}</td><td class="num hide-sm">{c.bonus || ''}</td><td class="hide-sm">{terms.find((t) => t.id === g.termId)?.name || ''}</td></tr>
            ); })}</tbody>
          </table></div>
        )}
      </Card>
      {!!shown.length && <Card title="How this was calculated"><ol class="small" style={{ paddingLeft: 18, margin: 0, lineHeight: 1.8 }}>{result.steps.map((s) => <li class="num">{s}</li>)}</ol></Card>}
      {editing && <RecordDrawer tableName="courseGrades" title={editing.id ? 'Edit course grade' : 'Add course grade'} fields={fields} initial={editing} onClose={() => setEditing(null)}
        transform={(v) => ({ ...v, percent: v.percent === '' ? null : v.percent, letter: v.letter?.trim() || null })} />}
    </div>
  );
}

/* ───────── Class grade calculator ───────── */
function ClassCalc({ scales }: { scales: GradeScale[] }) {
  const classes = useLive(() => table('classes').filter((c) => !c.archived).toArray(), []) || [];
  const [classId, setClassId] = useState('');
  const [scaleId, setScaleId] = useState('');
  const items = useLive(() => (classId ? table('gradeItems').where('classId').equals(classId).toArray() : Promise.resolve([] as Row[])), [classId]) || [];
  const [draft, setDraft] = useState({ name: '', category: '', score: '', max: '' });
  const cls = classes.find((c) => c.id === classId);
  const scale = scales.find((s) => s.id === scaleId) || scales[0];
  const weights = (cls?.weights || []).filter((w: any) => w.name);
  const res = classPercent(weights, items.map((i) => ({ category: i.category, score: Number(i.score) || 0, max: Number(i.max) || 0 })));
  const band = res.percent != null && scale ? bandFor(scale, res.percent) : null;
  const add = async () => {
    const score = Number(draft.score), max = Number(draft.max);
    if (!draft.name.trim() || isNaN(score) || !max || max <= 0) return toast('Enter a name, a score and a maximum above zero.', { kind: 'error' });
    if (weights.length && !draft.category) return toast('Choose a category.', { kind: 'error' });
    await save('gradeItems', { classId, name: draft.name.trim(), category: draft.category, score, max });
    setDraft({ name: '', category: draft.category, score: '', max: draft.max });
  };
  if (!classes.length) return <Card><Empty small title="Add a class first" text="Then record scores to see a weighted class grade." /></Card>;
  return (
    <div class="stack">
      <div class="toolbar">
        <select class="select" style={{ width: 'auto' }} aria-label="Class" value={classId} onChange={(e) => setClassId((e.target as HTMLSelectElement).value)}><option value="">Choose a class…</option>{classes.map((c) => <option value={c.id}>{c.name}</option>)}</select>
        <select class="select" style={{ width: 'auto' }} aria-label="Scale" value={scale?.id} onChange={(e) => setScaleId((e.target as HTMLSelectElement).value)}>{scales.map((s) => <option value={s.id}>{s.name}</option>)}</select>
      </div>
      {!classId ? <Card><Empty small title="Choose a class" text="Grade weights come from the class settings (Classes → edit → Grade weights)." /></Card> : (
        <div class="grid-2" style={{ gridTemplateColumns: 'minmax(0, 1.6fr) minmax(0, 1fr)' }}>
          <Card title="Scores">
            {!weights.length && <p class="small muted" style={{ marginBottom: 10 }}>This class has no weighted categories, so every point counts equally. Add weights by editing the class.</p>}
            <div class="table-wrap"><table class="tbl">
              <thead><tr><th>Item</th>{!!weights.length && <th>Category</th>}<th>Score</th><th /></tr></thead>
              <tbody>
                {items.map((i) => <tr><td>{i.name}</td>{!!weights.length && <td>{i.category}</td>}<td class="num">{i.score} / {i.max} <span class="muted">({round((i.score / i.max) * 100, 1)}%)</span></td><td><Button size="sm" variant="quiet" iconOnly icon="trash" label={`Delete ${i.name}`} onClick={() => remove('gradeItems', i.id)} /></td></tr>)}
                <tr>
                  <td><input class="input" aria-label="Item name" placeholder="e.g. Quiz 3" value={draft.name} onInput={(e) => setDraft({ ...draft, name: (e.target as HTMLInputElement).value })} /></td>
                  {!!weights.length && <td><select class="select" aria-label="Category" value={draft.category} onChange={(e) => setDraft({ ...draft, category: (e.target as HTMLSelectElement).value })}><option value="">Choose…</option>{weights.map((w: any) => <option value={w.name}>{w.name}</option>)}</select></td>}
                  <td><div class="hstack" style={{ flexWrap: 'nowrap', gap: 4 }}><input class="input num" type="number" step="any" aria-label="Score" placeholder="Score" style={{ width: 80 }} value={draft.score} onInput={(e) => setDraft({ ...draft, score: (e.target as HTMLInputElement).value })} /><span>/</span><input class="input num" type="number" step="any" aria-label="Maximum" placeholder="Max" style={{ width: 80 }} value={draft.max} onInput={(e) => setDraft({ ...draft, max: (e.target as HTMLInputElement).value })} onKeyDown={(e) => e.key === 'Enter' && add()} /></div></td>
                  <td><Button size="sm" variant="primary" iconOnly icon="plus" label="Add score" onClick={add} /></td>
                </tr>
              </tbody>
            </table></div>
          </Card>
          <Card title="Class grade">
            <div class="stat"><span class="stat__value">{res.percent != null ? `${round(res.percent, 1)}%` : '—'}</span><span class="stat__label">{band ? `${band.label} · ${band.points} points on ${scale.name}` : 'current grade'}</span></div>
            <ol class="small muted" style={{ paddingLeft: 18, marginTop: 14, lineHeight: 1.7 }}>{res.steps.map((s) => <li>{s}</li>)}</ol>
            {res.percent != null && <Button size="sm" style={{ marginTop: 10 }} onClick={async () => {
              const existing = await table('courseGrades').where('classId').equals(classId).first();
              await save('courseGrades', { id: existing?.id, classId, scaleId: scale.id, percent: round(res.percent!, 2), letter: null, credits: existing?.credits ?? 1, bonus: existing?.bonus ?? 0, termId: existing?.termId ?? cls?.termId ?? null });
              toast('Saved as the course grade in the GPA calculator');
            }}>Use as course grade for GPA</Button>}
          </Card>
        </div>
      )}
    </div>
  );
}
