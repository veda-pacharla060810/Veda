import { useEffect, useMemo, useState } from 'preact/hooks';
import { table, save, remove, type Row } from '../../data/db';
import { useLive } from '../../lib/hooks';
import { useRoute, setQuery } from '../../lib/router';
import { prefs, setPrefs } from '../../data/prefs';
import { useSignal } from '../../lib/signal';
import { Button, Card, Empty, PageHead, SearchInput, Tabs, Modal, confirmDialog, toast } from '../../components/ui';
import { RecordDrawer, type Field } from '../../components/Form';
import { CategoryManager, useCategories } from '../../components/Categories';
import { BarChart, HBars } from '../../components/Charts';
import { fmtMoney, toMinor, fromMinor, CURRENCIES } from '../../domain/money';
import { todayKey, monthKey, MONTHS, pad } from '../../domain/dates';
import { fmtDate } from '../../domain/format';
import { moduleName } from '../../app/registry';

const addMonth = (m: string, n: number) => { const [y, mo] = m.split('-').map(Number); const t = y * 12 + mo - 1 + n; return `${Math.floor(t / 12)}-${pad((t % 12) + 1)}`; };
const monthLabel = (m: string) => `${MONTHS[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`;

function expenseFields(cats: { value: string; label: string }[]): Field[] {
  return [
    { key: 'amount', label: `Amount${prefs.value.currency ? ` (${prefs.value.currency})` : ''}`, type: 'money', required: true, validate: (v) => (!v || v <= 0 ? 'Enter an amount above zero.' : null) },
    { key: 'date', label: 'Date', type: 'date', required: true },
    { key: 'description', label: 'Description', type: 'text', required: true, span: 2 },
    { key: 'categoryId', label: 'Category', type: 'select', options: cats },
    { key: 'method', label: 'Payment method (optional)', type: 'text', placeholder: 'Cash, card, transfer…' },
    { key: 'notes', label: 'Notes', type: 'textarea' },
  ];
}

export default function Finance() {
  const r = useRoute();
  const p = useSignal(prefs);
  const [tab, setTab] = useState<'expenses' | 'budgets' | 'analytics'>('expenses');
  const [month, setMonth] = useState(monthKey(todayKey()));
  const [q, setQ] = useState('');
  const [catFilter, setCatFilter] = useState('');
  const [editing, setEditing] = useState<Partial<Row> | null>(null);
  const [cats, setCats] = useState(false);
  const [currencyAsk, setCurrencyAsk] = useState(false);
  const categories = useCategories('finance');
  const expenses = useLive(() => table('expenses').toArray(), []) || [];
  const budgets = useLive(() => table('budgets').toArray(), []) || [];
  useEffect(() => {
    if (r.query.new) { setEditing({ date: todayKey() }); setQuery({ new: undefined }); }
    if (r.query.open) table('expenses').get(r.query.open).then((e) => { if (e) setEditing(e); setQuery({ open: undefined }); });
  }, [r.query.new, r.query.open]);

  const catOpts = categories.map((c) => ({ value: c.id, label: c.name }));
  const inMonth = expenses.filter((e) => e.date?.startsWith(month));
  const total = inMonth.reduce((s, e) => s + e.amount, 0);
  const prevTotal = expenses.filter((e) => e.date?.startsWith(addMonth(month, -1))).reduce((s, e) => s + e.amount, 0);
  const overall = budgets.find((b) => !b.categoryId && b.month === month) || budgets.find((b) => !b.categoryId && b.month === 'default');

  return (
    <div>
      <PageHead title={moduleName('finance')} sub={p.currency ? `Amounts in ${p.currency} · entered manually, never connected to a bank` : 'Entered manually, never connected to a bank'}>
        <Button onClick={() => setCurrencyAsk(true)}>{p.currency || 'Set currency'}</Button>
        <Button icon="settings" onClick={() => setCats(true)}>Categories</Button>
        <Button variant="primary" icon="plus" onClick={() => setEditing({ date: month === monthKey(todayKey()) ? todayKey() : `${month}-01` })}>Add expense</Button>
      </PageHead>
      <Tabs value={tab} onChange={(v) => setTab(v as any)} tabs={[{ id: 'expenses', label: 'Expenses' }, { id: 'budgets', label: 'Budgets' }, { id: 'analytics', label: 'Analytics' }]} />
      <div class="toolbar">
        <Button size="sm" iconOnly icon="chevL" label="Previous month" onClick={() => setMonth(addMonth(month, -1))} />
        <h2 style={{ fontSize: 'var(--fs-xl)', minWidth: 170, textAlign: 'center' }}>{monthLabel(month)}</h2>
        <Button size="sm" iconOnly icon="chevR" label="Next month" onClick={() => setMonth(addMonth(month, 1))} />
        <Button size="sm" onClick={() => setMonth(monthKey(todayKey()))}>This month</Button>
      </div>

      {tab === 'expenses' && (
        <div class="stack">
          <div class="grid-3">
            <Card variant="veil"><div class="stat"><span class="stat__value">{fmtMoney(total)}</span><span class="stat__label">spent in {MONTHS[Number(month.slice(5)) - 1]}</span></div></Card>
            <Card variant="veil"><div class="stat"><span class="stat__value">{inMonth.length}</span><span class="stat__label">expenses</span></div></Card>
            <Card variant="veil">{overall ? <div class="stat"><span class="stat__value" style={{ color: total > overall.amount ? 'var(--danger)' : undefined }}>{fmtMoney(Math.abs(overall.amount - total))}</span><span class="stat__label">{total > overall.amount ? 'over budget' : 'left in budget'}</span></div>
              : <div class="stat"><span class="stat__value">{prevTotal ? fmtMoney(prevTotal) : '—'}</span><span class="stat__label">last month</span></div>}</Card>
          </div>
          <Card variant="plain">
            <div class="toolbar">
              <SearchInput value={q} onInput={setQ} placeholder="Search expenses" />
              <select class="select" style={{ width: 'auto' }} aria-label="Filter by category" value={catFilter} onChange={(e) => setCatFilter((e.target as HTMLSelectElement).value)}>
                <option value="">All categories</option>{categories.map((c) => <option value={c.id}>{c.name}</option>)}<option value="none">No category</option>
              </select>
            </div>
            <ExpenseTable list={(q ? expenses : inMonth).filter((e) => !catFilter || (catFilter === 'none' ? !e.categoryId : e.categoryId === catFilter)).filter((e) => !q || [e.description, e.notes, e.method].some((s) => s?.toLowerCase().includes(q.toLowerCase())))}
              categories={categories} onOpen={setEditing} searching={!!q} />
          </Card>
        </div>
      )}
      {tab === 'budgets' && <Budgets month={month} categories={categories} budgets={budgets} expenses={inMonth} />}
      {tab === 'analytics' && <FinanceAnalytics month={month} expenses={expenses} categories={categories} />}

      {editing && <RecordDrawer tableName="expenses" title={editing.id ? 'Edit expense' : 'Add expense'} fields={expenseFields(catOpts)} initial={editing} onClose={() => setEditing(null)} />}
      {cats && <CategoryManager scope="finance" title="Spending categories" onClose={() => setCats(false)} usage={(id) => table('expenses').filter((e) => e.categoryId === id).count()} />}
      {currencyAsk && (
        <Modal title="Currency" onClose={() => setCurrencyAsk(false)} actions={<Button variant="primary" onClick={() => setCurrencyAsk(false)}>Done</Button>}>
          <p class="small muted">Amounts are stored as entered. Changing the currency only changes how they're labelled — it doesn't convert values.</p>
          <select class="select" aria-label="Currency" value={p.currency} onChange={(e) => setPrefs({ currency: (e.target as HTMLSelectElement).value })} style={{ marginTop: 10 }}>
            <option value="">Not set</option>{CURRENCIES.map((c) => <option value={c.code}>{c.code}</option>)}
          </select>
        </Modal>
      )}
    </div>
  );
}

function ExpenseTable({ list, categories, onOpen, searching }: { list: Row[]; categories: Row[]; onOpen: (e: Row) => void; searching: boolean }) {
  if (!list.length) return <Empty icon="finance" title={searching ? 'No expenses match' : 'No expenses this month'} text={searching ? undefined : 'Add expenses manually as you spend.'} />;
  const sorted = [...list].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  return (
    <div class="table-wrap">
      <table class="tbl">
        <thead><tr><th>Date</th><th>Description</th><th>Category</th><th class="hide-sm">Method</th><th style={{ textAlign: 'right' }}>Amount</th></tr></thead>
        <tbody>{sorted.map((e) => {
          const c = categories.find((x) => x.id === e.categoryId);
          return (
            <tr class="clickable" onClick={() => onOpen(e)} tabIndex={0} onKeyDown={(ev) => ev.key === 'Enter' && onOpen(e)}>
              <td class="num" style={{ whiteSpace: 'nowrap' }}>{fmtDate(e.date)}</td>
              <td>{e.description}</td>
              <td>{c ? <span class="hstack" style={{ gap: 6 }}><span class="dot" style={{ background: c.color }} />{c.name}</span> : <span class="muted">—</span>}</td>
              <td class="muted hide-sm">{e.method || ''}</td>
              <td class="num" style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>{fmtMoney(e.amount)}</td>
            </tr>
          );
        })}</tbody>
      </table>
    </div>
  );
}

function BudgetInput({ value, onSave, label }: { value?: number; onSave: (v: number | null) => void; label: string }) {
  const [v, setV] = useState(value != null ? String(fromMinor(value)) : '');
  useEffect(() => setV(value != null ? String(fromMinor(value)) : ''), [value]);
  return <input class="input num" type="number" min={0} step="0.01" inputMode="decimal" aria-label={label} placeholder="No budget" style={{ width: 140 }} value={v}
    onInput={(e) => setV((e.target as HTMLInputElement).value)} onBlur={() => onSave(v === '' ? null : toMinor(v))} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />;
}

function Budgets({ month, categories, budgets, expenses }: { month: string; categories: Row[]; budgets: Row[]; expenses: Row[] }) {
  const find = (cat: string | null, m: string) => budgets.find((b) => (b.categoryId || null) === cat && b.month === m);
  const effective = (cat: string | null) => find(cat, month) || find(cat, 'default');
  const setBudget = async (cat: string | null, m: string, amount: number | null) => {
    const b = find(cat, m);
    if (amount == null || isNaN(amount)) { if (b) await remove('budgets', b.id); return; }
    await save('budgets', { id: b?.id, categoryId: cat, month: m, amount });
    toast('Budget saved');
  };
  const spentFor = (cat: string | null) => expenses.filter((e) => (cat ? e.categoryId === cat : true)).reduce((s, e) => s + e.amount, 0);
  const rows: { id: string | null; name: string; color?: string }[] = [{ id: null, name: 'Total monthly budget' }, ...categories.map((c) => ({ id: c.id, name: c.name, color: c.color }))];
  return (
    <Card>
      <p class="small muted" style={{ marginBottom: 14 }}>Set a default budget that applies every month, and optionally override it for {monthLabel(month)}. Leave a field empty for no budget.</p>
      <div class="table-wrap">
        <table class="tbl">
          <thead><tr><th>Budget</th><th>Every month</th><th>Only {MONTHS[Number(month.slice(5)) - 1]}</th><th>Spent</th><th style={{ minWidth: 160 }}>Progress</th></tr></thead>
          <tbody>{rows.map((r) => {
            const eff = effective(r.id);
            const spent = spentFor(r.id);
            return (
              <tr>
                <td><span class="hstack" style={{ gap: 6 }}>{r.color && <span class="dot" style={{ background: r.color }} />}{!r.id ? <b>{r.name}</b> : r.name}</span></td>
                <td><BudgetInput label={`${r.name} every month`} value={find(r.id, 'default')?.amount} onSave={(v) => setBudget(r.id, 'default', v)} /></td>
                <td><BudgetInput label={`${r.name} this month`} value={find(r.id, month)?.amount} onSave={(v) => setBudget(r.id, month, v)} /></td>
                <td class="num">{fmtMoney(spent)}</td>
                <td>{eff ? <><div class={'bar' + (spent > eff.amount ? ' bar--over' : '')}><i style={{ width: Math.min(100, (spent / Math.max(1, eff.amount)) * 100) + '%' }} /></div>
                  <div class="xs muted" style={{ marginTop: 3 }}>{spent > eff.amount ? `${fmtMoney(spent - eff.amount)} over` : `${fmtMoney(eff.amount - spent)} remaining`}</div></> : <span class="xs muted">No budget</span>}</td>
              </tr>
            );
          })}</tbody>
        </table>
      </div>
      {!categories.length && <p class="small muted" style={{ marginTop: 10 }}>Create spending categories to set per-category budgets.</p>}
    </Card>
  );
}

function FinanceAnalytics({ month, expenses, categories }: { month: string; expenses: Row[]; categories: Row[] }) {
  const inMonth = expenses.filter((e) => e.date?.startsWith(month));
  const prev = addMonth(month, -1);
  const prevTotal = expenses.filter((e) => e.date?.startsWith(prev)).reduce((s, e) => s + e.amount, 0);
  const total = inMonth.reduce((s, e) => s + e.amount, 0);
  const byCat = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of inMonth) m.set(e.categoryId || '', (m.get(e.categoryId || '') || 0) + e.amount);
    return [...m.entries()].map(([id, v]) => { const c = categories.find((x) => x.id === id); return { label: c?.name || 'No category', value: v, color: c?.color, sub: total ? `${Math.round((v / total) * 100)}%` : '' }; }).sort((a, b) => b.value - a.value);
  }, [inMonth, categories]);
  const trend = Array.from({ length: 12 }, (_, i) => addMonth(month, i - 11)).map((m) => ({ label: MONTHS[Number(m.slice(5)) - 1].slice(0, 3), value: fromMinor(expenses.filter((e) => e.date?.startsWith(m)).reduce((s, e) => s + e.amount, 0)), highlight: m === month }));
  const year = month.slice(0, 4);
  const yearExp = expenses.filter((e) => e.date?.startsWith(year));
  const yearTotal = yearExp.reduce((s, e) => s + e.amount, 0);
  const monthsWithData = new Set(yearExp.map((e) => e.date.slice(0, 7))).size;
  if (!expenses.length) return <Card><Empty icon="analytics" title="No spending data yet" text="Charts appear once you've added expenses." /></Card>;
  return (
    <div class="stack">
      <div class="grid-3">
        <Card variant="veil"><div class="stat"><span class="stat__value">{fmtMoney(total)}</span><span class="stat__label">{monthLabel(month)}</span></div>
          {prevTotal > 0 && <div class="small muted" style={{ marginTop: 6 }}>{total >= prevTotal ? '▲' : '▼'} {fmtMoney(Math.abs(total - prevTotal))} vs {MONTHS[Number(prev.slice(5)) - 1]}</div>}</Card>
        <Card variant="veil"><div class="stat"><span class="stat__value">{fmtMoney(yearTotal)}</span><span class="stat__label">total in {year}</span></div></Card>
        <Card variant="veil"><div class="stat"><span class="stat__value">{monthsWithData ? fmtMoney(Math.round(yearTotal / monthsWithData)) : '—'}</span><span class="stat__label">average per month with spending ({monthsWithData})</span></div></Card>
      </div>
      <div class="grid-2">
        <Card variant="plain" title="By category">{byCat.length ? <HBars data={byCat} format={(n) => fmtMoney(n)} /> : <p class="small muted">No expenses this month.</p>}</Card>
        <Card title="Last 12 months"><BarChart data={trend} label="Spending per month" format={(n) => fmtMoney(toMinor(n)).replace(/\.00$/, '')} /></Card>
      </div>
    </div>
  );
}
