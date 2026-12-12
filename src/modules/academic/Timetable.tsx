import { useState } from 'preact/hooks';
import { table, save, remove, kvSet, type Row } from '../../data/db';
import { useLive } from '../../lib/hooks';
import { Button, Card, Empty, Modal, Seg, confirmDialog, toast } from '../../components/ui';
import { RecordDrawer, type Field } from '../../components/Form';
import { loadTT, dayKeyFor, dayKeys, dayLabel, type TimetableConfig } from './timetableLogic';
import { todayKey, WEEKDAYS, timeToMin, addDays } from '../../domain/dates';
import { fmtTime, fmtDate } from '../../domain/format';

export function Timetable() {
  const cfg = useLive(() => loadTT(), []);
  const [setup, setSetup] = useState(false);
  const [editing, setEditing] = useState<Partial<Row> | null>(null);
  const [copyFrom, setCopyFrom] = useState<string | null>(null);
  const slots = useLive(() => table('timetable').toArray(), []) || [];
  const classes = useLive(() => table('classes').toArray(), []) || [];
  if (!cfg) return null;
  const keys = dayKeys(cfg);
  const todayK = dayKeyFor(cfg, todayKey());
  const mine = slots.filter((s) => (s.mode || 'weekly') === cfg.mode);
  const fields: Field[] = [
    { key: 'kind', label: 'Type', type: 'select', required: true, options: [{ value: 'class', label: 'Class period' }, { value: 'break', label: 'Break' }, { value: 'other', label: 'Other (assembly, study hall…)' }] },
    { key: 'dayKey', label: 'Day', type: 'select', required: true, options: keys.map((k) => ({ value: k, label: dayLabel(cfg, k) })) },
    { key: 'classId', label: 'Class', type: 'ref', refTable: 'classes', refLabel: 'name', show: (v) => v.kind === 'class', required: true, refFilter: (c) => !c.archived },
    { key: 'label', label: 'Label', type: 'text', show: (v) => v.kind !== 'class', placeholder: 'e.g. Lunch, Break, Assembly' },
    { key: 'period', label: 'Period name (optional)', type: 'text', placeholder: 'e.g. P1, Block A' },
    { key: 'start', label: 'Start time', type: 'time', required: true },
    { key: 'end', label: 'End time', type: 'time', required: true, validate: (v, a) => (v && a.start && timeToMin(v) <= timeToMin(a.start) ? 'End must be after start.' : null) },
    { key: 'room', label: 'Room (optional)', type: 'text' },
  ];
  return (
    <div>
      <div class="toolbar">
        <div class="small muted">{cfg.mode === 'weekly' ? 'Weekly timetable' : `${cfg.rotationDays.length}-day rotation (${cfg.rotationDays.map((d) => d.name).join(', ')})`}
          {todayK && <> · Today is <b>{dayLabel(cfg, todayK)}</b></>}</div>
        <span class="grow" />
        <Button icon="settings" onClick={() => setSetup(true)}>Timetable setup</Button>
        <Button variant="primary" icon="plus" disabled={!keys.length} onClick={() => setEditing({ kind: 'class', dayKey: keys[0] })}>Add period</Button>
      </div>
      {!keys.length ? <Card><Empty icon="calendar" title="Choose your school days" text="Open Timetable setup to choose which days you have classes and whether you follow a weekly or rotating schedule." action={<Button variant="primary" onClick={() => setSetup(true)}>Timetable setup</Button>} /></Card>
        : !mine.length ? <Card><Empty icon="calendar" title="Your timetable is empty" text="Add each period with your own start and end times. Nothing is generated for you." action={<Button variant="primary" onClick={() => setEditing({ kind: 'class', dayKey: keys[0] })}>Add the first period</Button>} /></Card> : (
        <div class="tt">
          {keys.map((k) => {
            const daySlots = mine.filter((s) => s.dayKey === k).sort((a, b) => timeToMin(a.start) - timeToMin(b.start));
            return (
              <div class={'tt__day' + (k === todayK ? ' today' : '')}>
                <div class="spread"><b class="serif">{dayLabel(cfg, k)}</b><div class="hstack" style={{ gap: 0 }}>
                  <Button size="sm" variant="quiet" iconOnly icon="copy" label={`Copy ${dayLabel(cfg, k)} to another day`} disabled={!daySlots.length} onClick={() => setCopyFrom(k)} />
                  <Button size="sm" variant="quiet" iconOnly icon="plus" label={`Add period to ${dayLabel(cfg, k)}`} onClick={() => setEditing({ kind: 'class', dayKey: k, start: daySlots.length ? daySlots[daySlots.length - 1].end : '' })} />
                </div></div>
                {!daySlots.length && <span class="xs muted">No periods</span>}
                {daySlots.map((s) => {
                  const c = classes.find((x) => x.id === s.classId);
                  return (
                    <div class={'tt__slot' + (s.kind === 'break' ? ' tt__slot--break' : '')} style={{ '--c': c?.color } as any} onClick={() => setEditing(s)} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && setEditing(s)}>
                      <div class="xs num muted">{s.period ? s.period + ' · ' : ''}{fmtTime(s.start)}–{fmtTime(s.end)}</div>
                      <b>{s.kind === 'class' ? c?.name || 'Class removed' : s.label || (s.kind === 'break' ? 'Break' : 'Other')}</b>
                      {(s.room || (s.kind === 'class' && c?.room)) && <div class="xs muted">{s.room || c?.room}</div>}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      )}
      {editing && <RecordDrawer tableName="timetable" title={editing.id ? 'Edit period' : 'Add period'} fields={fields} initial={{ mode: cfg.mode, ...editing }} onClose={() => setEditing(null)} transform={(v) => ({ ...v, mode: cfg.mode, classId: v.kind === 'class' ? v.classId : null })} />}
      {setup && <Setup cfg={cfg} onClose={() => setSetup(false)} />}
      {copyFrom && <CopyDay cfg={cfg} from={copyFrom} slots={mine.filter((s) => s.dayKey === copyFrom)} onClose={() => setCopyFrom(null)} />}
    </div>
  );
}

function CopyDay({ cfg, from, slots, onClose }: { cfg: TimetableConfig; from: string; slots: Row[]; onClose: () => void }) {
  const [to, setTo] = useState<string[]>([]);
  return (
    <Modal title={`Copy ${dayLabel(cfg, from)}`} onClose={onClose} actions={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!to.length} onClick={async () => {
      for (const k of to) for (const s of slots) { const { id, createdAt, updatedAt, ...rest } = s; await save('timetable', { ...rest, dayKey: k }); }
      toast(`Copied ${slots.length} period(s) to ${to.length} day(s)`); onClose();
    }}>Copy</Button></>}>
      <p class="small muted">The {slots.length} period(s) will be added to the days you choose. Existing periods there are kept.</p>
      <div class="hstack" style={{ marginTop: 10 }}>{dayKeys(cfg).filter((k) => k !== from).map((k) => <button class="chip chip--btn" aria-pressed={to.includes(k)} onClick={() => setTo(to.includes(k) ? to.filter((x) => x !== k) : [...to, k])}>{dayLabel(cfg, k)}</button>)}</div>
    </Modal>
  );
}

function Setup({ cfg, onClose }: { cfg: TimetableConfig; onClose: () => void }) {
  const [c, setC] = useState<TimetableConfig>({ ...cfg, rotationDays: [...cfg.rotationDays], skipDates: [...cfg.skipDates] });
  const [skip, setSkip] = useState('');
  const saveCfg = async () => {
    if (c.mode === 'rotation') {
      if (!c.rotationDays.length || c.rotationDays.some((d) => !d.name.trim())) return toast('Give every rotation day a name.', { kind: 'error' });
      if (!c.anchorDate) return toast('Choose a date that is the first day of the rotation.', { kind: 'error' });
    }
    if (c.mode !== cfg.mode && !(await confirmDialog({ title: 'Switch timetable type?', message: 'Periods you created for the other type are kept and will come back if you switch again.', confirm: 'Switch' }))) return;
    await kvSet('timetableConfig', c);
    toast('Timetable setup saved');
    onClose();
  };
  return (
    <Modal title="Timetable setup" wide onClose={onClose} actions={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={saveCfg}>Save</Button></>}>
      <div class="stack">
        <div class="field"><label>Schedule type</label>
          <Seg value={c.mode} onChange={(m) => setC({ ...c, mode: m })} label="Schedule type" options={[{ id: 'weekly', label: 'Same every week' }, { id: 'rotation', label: 'Rotating days (A/B, Day 1–N)' }]} /></div>
        <div class="field"><label>School days</label>
          <div class="hstack" style={{ gap: 4 }}>{[1, 2, 3, 4, 5, 6, 0].map((d) => <button type="button" class="chip chip--btn" aria-pressed={c.schoolDays.includes(d)} onClick={() => setC({ ...c, schoolDays: c.schoolDays.includes(d) ? c.schoolDays.filter((x) => x !== d) : [...c.schoolDays, d] })}>{WEEKDAYS[d]}</button>)}</div></div>
        {c.mode === 'rotation' && (
          <>
            <div class="field"><label>Rotation days (in order)</label>
              <div class="stack-sm">{c.rotationDays.map((d, i) => (
                <div class="hstack" style={{ flexWrap: 'nowrap' }}>
                  <span class="small muted" style={{ width: 24 }}>{i + 1}.</span>
                  <input class="input" aria-label={`Rotation day ${i + 1} name`} value={d.name} onInput={(e) => setC({ ...c, rotationDays: c.rotationDays.map((x, j) => (j === i ? { ...x, name: (e.target as HTMLInputElement).value } : x)) })} />
                  <Button size="sm" variant="quiet" iconOnly icon="x" label="Remove day" disabled={c.rotationDays.length <= 1} onClick={() => setC({ ...c, rotationDays: c.rotationDays.filter((_, j) => j !== i) })} />
                </div>
              ))}
                <div><Button size="sm" icon="plus" onClick={() => setC({ ...c, rotationDays: [...c.rotationDays, { key: 'r' + Date.now().toString(36), name: `Day ${c.rotationDays.length + 1}` }] })}>Add rotation day</Button></div>
              </div></div>
            <div class="field"><label for="tt-anchor">A date that was “{c.rotationDays[0]?.name || 'day 1'}”</label><input id="tt-anchor" type="date" class="input" style={{ maxWidth: 200 }} value={c.anchorDate} onInput={(e) => setC({ ...c, anchorDate: (e.target as HTMLInputElement).value })} /><span class="hint">The rotation counts school days from this date, skipping no-school days below.</span></div>
          </>
        )}
        <div class="field"><label>No-school days (holidays, breaks)</label>
          <div class="hstack" style={{ flexWrap: 'nowrap', maxWidth: 360 }}><input type="date" class="input" aria-label="No-school date" value={skip} onInput={(e) => setSkip((e.target as HTMLInputElement).value)} /><Button size="sm" disabled={!skip} onClick={() => { setC({ ...c, skipDates: [...new Set([...c.skipDates, skip])].sort() }); setSkip(''); }}>Add</Button></div>
          {!!c.skipDates.length && <div class="hstack" style={{ gap: 6, marginTop: 6 }}>{c.skipDates.map((d) => <span class="chip">{fmtDate(d)}<button class="x" aria-label={`Remove ${d}`} onClick={() => setC({ ...c, skipDates: c.skipDates.filter((x) => x !== d) })}>×</button></span>)}</div>}
        </div>
        {c.mode === 'rotation' && c.anchorDate && (
          <div class="notice notice--info">Preview: {Array.from({ length: 7 }, (_, i) => addDays(todayKey(), i)).map((d) => { const k = dayKeyFor(c, d); return `${fmtDate(d).slice(0, 5)} ${k ? dayLabel(c, k) : '—'}`; }).join(' · ')}</div>
        )}
      </div>
    </Modal>
  );
}
