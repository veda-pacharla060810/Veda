import { useEffect, useState } from 'preact/hooks';
import { table, type Row, db } from '../../data/db';
import { useLive } from '../../lib/hooks';
import { useRoute, setQuery } from '../../lib/router';
import { Button, Card, Empty, PageHead, confirmDialog, toast } from '../../components/ui';
import { RecordDrawer, type Field } from '../../components/Form';
import { MiniCalendar } from '../../components/MiniCalendar';
import { periodEstimate } from '../../domain/stats';
import { addDays, diffDays, todayKey } from '../../domain/dates';
import { fmtDate } from '../../domain/format';
import { moduleName, setModuleState, moduleState } from '../../app/registry';
import { navigate } from '../../lib/router';

const fields: Field[] = [
  { key: 'start', label: 'Start date', type: 'date', required: true },
  { key: 'end', label: 'End date (optional)', type: 'date', validate: (v, a) => (v && a.start && v < a.start ? 'End date is before the start date.' : null) },
  { key: 'notes', label: 'Notes (optional)', type: 'textarea' },
];

export default function Period() {
  const r = useRoute();
  const [editing, setEditing] = useState<Partial<Row> | null>(null);
  const recs = useLive(() => table('period').orderBy('start').reverse().toArray(), []) || [];
  useEffect(() => { if (r.query.new) { setEditing({ start: todayKey() }); setQuery({ new: undefined }); } }, [r.query.new]);
  const est = periodEstimate(recs.map((x) => x.start));
  const marks: Record<string, string[]> = {};
  for (const x of recs) { const end = x.end || x.start; for (let d = x.start, i = 0; d <= end && i < 15; d = addDays(d, 1), i++) marks[d] = ['var(--accent-strong)']; }
  if (est) marks[est.next] = [...(marks[est.next] || []), 'var(--line)'];

  const deleteAll = async () => {
    if (!(await confirmDialog({ title: 'Delete all period data?', message: `This permanently removes ${recs.length} record(s) from this device.`, confirm: 'Delete everything', danger: true, typeToConfirm: 'DELETE' }))) return;
    await table('period').clear();
    toast('All period data deleted');
  };
  return (
    <div>
      <PageHead title={moduleName('period')} sub="Optional and private. Stored only on this device.">
        <Button variant="primary" icon="plus" onClick={() => setEditing({ start: todayKey() })}>Record a period</Button>
      </PageHead>
      <div class="grid-2" style={{ gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1.4fr)' }}>
        <div class="stack">
          <Card><MiniCalendar marks={marks} onPick={(d) => setEditing({ start: d })} /></Card>
          <Card title="Estimate">
            {est ? (
              <div class="stack-sm">
                <div class="stat"><span class="stat__value">{fmtDate(est.next, { long: true })}</span><span class="stat__label">estimated next start</span></div>
                <p class="small muted">This is only an estimate: the average of your last {est.basedOn} recorded cycle{est.basedOn === 1 ? '' : 's'} ({est.avgCycle} days) added to your most recent start date. It is not medical advice and cycles naturally vary.</p>
              </div>
            ) : <p class="small muted">Record at least two start dates to see an estimate. Estimates are never presented as certain.</p>}
          </Card>
        </div>
        <Card title="Records">
          {!recs.length ? <Empty icon="period" title="No records yet" text="Add start dates (and end dates if you like). Nothing is recorded automatically." /> : (
            <div class="list">{recs.map((x, i) => {
              const prev = recs[i + 1];
              return (
                <div class="row row--click" onClick={() => setEditing(x)}>
                  <div class="row__main"><div class="row__title">{fmtDate(x.start, { long: true })}{x.end ? ` – ${fmtDate(x.end, { long: true })}` : ''}</div>
                    <div class="row__meta">{x.end && <span>{diffDays(x.start, x.end) + 1} days</span>}{prev && <span>{diffDays(prev.start, x.start)} days since previous start</span>}{x.notes && <span class="ellipsis">{x.notes}</span>}</div></div>
                </div>
              );
            })}</div>
          )}
          <div class="divider" />
          <div class="hstack">
            <Button size="sm" variant="danger" disabled={!recs.length} onClick={deleteAll}>Delete all period data</Button>
            <Button size="sm" onClick={async () => { await setModuleState({ enabled: { ...moduleState.value.enabled, period: false } }); toast('Period Tracker turned off. Your records are kept.'); navigate(''); }}>Turn this module off</Button>
          </div>
        </Card>
      </div>
      {editing && <RecordDrawer tableName="period" title={editing.id ? 'Edit record' : 'Record a period'} fields={fields} initial={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
