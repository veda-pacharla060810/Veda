import { useEffect, useState } from 'preact/hooks';
import { useSignal } from '../../lib/signal';
import { useLive, useTick } from '../../lib/hooks';
import { prefs, setPrefs } from '../../data/prefs';
import { table, save } from '../../data/db';
import { isEnabled, moduleState, moduleName } from '../../app/registry';
import { WIDGETS, loadLayout, saveLayout, type LayoutItem, type WidgetSize } from './meta';
import { Button, Card, Drawer, Empty } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { fmtDate, fmtNowTime, greeting, fmtTime, relDay, countdown, fmtShort } from '../../domain/format';
import { todayKey, addDays, monthKey, startOfWeek } from '../../domain/dates';
import { navigate } from '../../lib/router';
import { QUICK_ACTIONS, quickNew } from '../../app/Shell';
import { PhotoCarousel } from './PhotoCarousel';
import { MiniCalendar } from '../../components/MiniCalendar';
import { calendarItems, deadlines } from '../../app/providers';
import { sortTasks, setTaskDone } from '../tasks/logic';
import { entriesForDate } from '../planner/logic';
import { toggleCheck } from '../habits/logic';
import { isDue, currentStreak } from '../../domain/stats';
import { fmtMoney } from '../../domain/money';
import { KindBadge } from '../../components/Files';
import { plainText } from '../../lib/markdown';
import { goalProgress } from '../goals/progress';

export default function Dashboard() {
  useSignal(moduleState);
  const p = useSignal(prefs);
  const [layout, setLayout] = useState<LayoutItem[] | null>(null);
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  useEffect(() => { loadLayout().then(setLayout); document.title = 'VEDA · Command Center'; }, []);
  if (!layout) return null;

  const available = (id: string) => { const w = WIDGETS.find((x) => x.id === id); return !!w && (!w.mod || isEnabled(w.mod)); };
  const visible = layout.filter((l) => !l.hidden && available(l.id));
  const update = (next: LayoutItem[]) => { setLayout(next); saveLayout(next); };
  const move = (id: string, dir: -1 | 1) => {
    const vis = layout.filter((l) => !l.hidden && available(l.id));
    const i = vis.findIndex((l) => l.id === id), j = i + dir;
    if (j < 0 || j >= vis.length) return;
    const a = layout.indexOf(vis[i]), b = layout.indexOf(vis[j]);
    const next = [...layout]; [next[a], next[b]] = [next[b], next[a]];
    update(next);
  };
  const dropOn = (targetId: string) => {
    if (!dragId || dragId === targetId) return;
    const next = layout.filter((l) => l.id !== dragId);
    const idx = next.findIndex((l) => l.id === targetId);
    next.splice(idx, 0, layout.find((l) => l.id === dragId)!);
    update(next);
    setDragId(null);
  };
  const setSize = (id: string, size: WidgetSize) => update(layout.map((l) => (l.id === id ? { ...l, size } : l)));
  const hide = (id: string) => update(layout.map((l) => (l.id === id ? { ...l, hidden: true } : l)));
  const hiddenAvailable = layout.filter((l) => l.hidden && available(l.id));

  return (
    <div>
      <div class="dash__arrange">
        {editing && <Button size="sm" icon="plus" onClick={() => setAdding(true)}>Add widget</Button>}
        {editing ? <Button size="sm" variant="primary" icon="check" onClick={() => setEditing(false)}>Done arranging</Button>
          : <button class="link dash__arrange-link" onClick={() => setEditing(true)}><Icon name="layout" size={14} />Arrange this page</button>}
      </div>
      {!visible.length && <Card><Empty icon="layout" title="Your dashboard is empty" text="Add the widgets you want to see here." action={<Button variant="primary" onClick={() => { setEditing(true); setAdding(true); }}>Add widgets</Button>} /></Card>}
      <div class={'dash' + (editing ? ' dash--editing' : '')}>
        {visible.map((l, i) => (
          <div class={`dash__cell size-${l.size} w-${l.id}`} key={l.id} draggable={editing}
            onDragStart={() => setDragId(l.id)} onDragOver={(e) => editing && e.preventDefault()} onDrop={() => dropOn(l.id)}>
            {editing && (
              <div class="dash__tools" role="toolbar" aria-label={`${WIDGETS.find((w) => w.id === l.id)?.title} widget`}>
                <Icon name="drag" class="dash__grip" />
                <span class="small ellipsis grow"><b>{WIDGETS.find((w) => w.id === l.id)?.title}</b></span>
                <Button size="sm" variant="quiet" iconOnly icon="arrowUp" label="Move earlier" disabled={i === 0} onClick={() => move(l.id, -1)} />
                <Button size="sm" variant="quiet" iconOnly icon="arrowDown" label="Move later" disabled={i === visible.length - 1} onClick={() => move(l.id, 1)} />
                <select class="select" style={{ width: 74, minHeight: 32, height: 32, padding: '0 26px 0 8px', fontSize: 12 }} aria-label="Widget size" value={l.size} onChange={(e) => setSize(l.id, (e.target as HTMLSelectElement).value as WidgetSize)}>
                  <option value="S">S</option><option value="M">M</option><option value="L">L</option><option value="XL">XL</option>
                </select>
                <Button size="sm" variant="quiet" iconOnly icon="eyeOff" label="Hide widget" onClick={() => hide(l.id)} />
              </div>
            )}
            <Widget id={l.id} />
          </div>
        ))}
      </div>
      {adding && (
        <Drawer title="Add widgets" onClose={() => setAdding(false)}>
          {!hiddenAvailable.length ? <Empty small title="Every available widget is already on your dashboard." text="Turn on more modules in Settings to get more widgets." /> : (
            <div class="list">
              {hiddenAvailable.map((l) => {
                const w = WIDGETS.find((x) => x.id === l.id)!;
                return (
                  <div class="row">
                    <div class="row__main"><div class="row__title">{w.title}</div><div class="row__meta">{w.description}</div></div>
                    <Button size="sm" variant="primary" icon="plus" onClick={() => update(layout.map((x) => (x.id === l.id ? { ...x, hidden: false } : x)))}>Add</Button>
                  </div>
                );
              })}
            </div>
          )}
        </Drawer>
      )}
    </div>
  );
}

function Widget({ id }: { id: string }) {
  switch (id) {
    case 'welcome': return <Welcome />;
    case 'photos': return <PhotoCarousel />;
    case 'quick': return <QuickActions />;
    case 'priorities': return <Priorities />;
    case 'today': return <TodaySchedule />;
    case 'calendar': return <CalendarWidget />;
    case 'deadlines': return <Deadlines />;
    case 'progress': return <Progress />;
    case 'habitsToday': return <HabitsToday />;
    case 'notes': return <RecentNotes />;
    case 'materials': return <RecentMaterials />;
    case 'exams': return <ExamCountdowns />;
    case 'budget': return <BudgetWidget />;
    default: return null;
  }
}

function Welcome() {
  const p = useSignal(prefs);
  useTick(15000);
  const [editing, setEditing] = useState(false);
  const [msg, setMsg] = useState(p.greetingMessage);
  const now = new Date();
  const needsBackup = useLive(async () => {
    const days = p.backupReminderDays;
    if (!days) return false;
    const last = p.lastBackupAt ? new Date(p.lastBackupAt).getTime() : 0;
    if (Date.now() - last < days * 86400000) return false;
    const n = (await table('tasks').count()) + (await table('events').count()) + (await table('journal').count()) + (await table('notes').count()) + (await table('files').count()) + (await table('expenses').count());
    return n > 0;
  }, [p.lastBackupAt, p.backupReminderDays]);
  const [first, ...rest] = greeting(now).split(' ');
  return (
    <section class="welcome">
      <p class="eyebrow welcome__date">{fmtDate(todayKey(), { long: true, weekday: true })}<span class="welcome__time num">{fmtNowTime(now)}</span></p>
      <h1 class="welcome__greet">{first} <em>{rest.join(' ')}</em>{p.name ? <>,<br /><span class="welcome__name">{p.name}</span></> : null}</h1>
      {editing ? (
        <form class="hstack welcome__form" onSubmit={(e) => { e.preventDefault(); setPrefs({ greetingMessage: msg.trim() }); setEditing(false); }}>
          <input class="input grow" value={msg} autoFocus placeholder="A line to yourself" aria-label="Personal message" onInput={(e) => setMsg((e.target as HTMLInputElement).value)} />
          <Button type="submit" variant="primary" size="sm">Keep</Button>
          <Button size="sm" variant="quiet" onClick={() => setEditing(false)}>Cancel</Button>
        </form>
      ) : (
        <button class="welcome__msg" onClick={() => { setMsg(p.greetingMessage); setEditing(true); }} title="Edit your message">
          {p.greetingMessage ? <span>“{p.greetingMessage}”</span> : <span class="welcome__placeholder">Write yourself a line for today…</span>}
          <Icon name="edit" />
        </button>
      )}
      {needsBackup && (
        <p class="welcome__note">
          <span class="dot" style={{ background: 'var(--warn)' }} />
          {p.lastBackupAt ? `It's been a while since your last backup.` : `You haven't made a backup yet.`} Everything lives only in this browser. <a class="link" href="#/settings?tab=data">Make one now</a>
        </p>
      )}
    </section>
  );
}

const QUICK_PHRASE: Record<string, string> = {
  task: 'a task', event: 'an event', schedule: 'a block of time', expense: 'an expense', note: 'a note', goal: 'a goal', habit: 'a habit',
  journal: 'a journal entry', assignment: 'an assignment', exam: 'an exam', material: 'study material',
};
function QuickActions() {
  useSignal(moduleState);
  const items = QUICK_ACTIONS.filter((q) => isEnabled(q.mod));
  if (!items.length) return <p class="small muted">Turn on modules in Settings to begin something here.</p>;
  return (
    <section class="quick" aria-label="Quick actions">
      <span class="eyebrow">Begin something</span>
      <p class="quick__line">
        {items.map((q, i) => (
          <>
            <button class="quick__btn" onClick={() => quickNew(q.route)}>{QUICK_PHRASE[q.id] || q.label}</button>
            {i < items.length - 1 && <span class="quick__sep" aria-hidden="true">·</span>}
          </>
        ))}
      </p>
    </section>
  );
}

const ROMAN = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii'];
function Priorities() {
  const tasks = useLive(() => table('tasks').where('status').equals('open').toArray(), []) || [];
  const top = tasks.filter((t) => (t.priority && t.priority !== 'none') || t.due).sort(sortTasks).slice(0, 6);
  const [draft, setDraft] = useState('');
  return (
    <Card variant="plain" eyebrow="In focus" title="Priorities" actions={<a class="btn btn--quiet btn--sm" href="#/tasks">All tasks</a>} class="w-priorities__card">
      {!top.length ? <Empty small title="Nothing pressing" text="Tasks with a priority or a due date gather here." /> : (
        <ol class="numbered">
          {top.map((t, i) => (
            <li>
              <span class="numbered__n">{ROMAN[i]}.</span>
              <div class="grow" style={{ cursor: 'pointer', minWidth: 0 }} onClick={() => navigate('tasks', { open: t.id })}>
                <div class="numbered__title">{t.title}</div>
                <div class="row__meta">{t.priority && t.priority !== 'none' && <span class="hstack" style={{ gap: 5 }}><span class={`pri pri--${t.priority}`} />{t.priority}</span>}{t.due && <span class={t.due < todayKey() ? 'badge-high' : ''}>{relDay(t.due)}</span>}</div>
              </div>
              <input type="checkbox" class="tick" aria-label={`Complete ${t.title}`} onChange={() => setTaskDone(t, true)} />
            </li>
          ))}
        </ol>
      )}
      <form class="inline-add" onSubmit={async (e) => { e.preventDefault(); if (!draft.trim()) return; await save('tasks', { title: draft.trim(), status: 'open', priority: 'high', subtasks: [], tags: [] }); setDraft(''); }}>
        <input class="input" value={draft} placeholder="Add a priority…" aria-label="New priority" onInput={(e) => setDraft((e.target as HTMLInputElement).value)} />
        <Button type="submit" size="sm" variant="quiet" iconOnly icon="plus" label="Add priority" />
      </form>
    </Card>
  );
}

function TodaySchedule() {
  const today = todayKey();
  const entries = useLive(() => entriesForDate(today), [today]) || [];
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const toMin = (t?: string) => (t ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)) : NaN);
  return (
    <Card variant="veil" eyebrow="The shape of today" title={<h3 class="card__title">Today's <em>schedule</em></h3>} actions={<a class="btn btn--quiet btn--sm" href="#/planner">Planner</a>}>
      {!entries.length ? <Empty small title="An open day" text="Your schedule only ever holds the blocks you add yourself." action={<button class="link" onClick={() => quickNew('planner')}>Add a block of time</button>} /> : (
        <ol class="timeline">
          {entries.map((e) => {
            const past = !isNaN(toMin(e.end || e.start)) && toMin(e.end || e.start) < nowMin;
            const nowOn = !isNaN(toMin(e.start)) && toMin(e.start) <= nowMin && (!e.end || toMin(e.end) > nowMin);
            return (
              <li class={(past ? 'past' : '') + (nowOn ? ' now' : '')} style={{ '--c': e.color || 'var(--accent)' } as any}>
                <span class="timeline__time num">{e.start ? fmtTime(e.start) : 'Any time'}</span>
                <span class="timeline__dot" />
                <div class="timeline__body"><div class="timeline__title">{e.title}</div>{e.end && <div class="row__meta">until {fmtTime(e.end)}{nowOn && <span class="chip">now</span>}</div>}</div>
              </li>
            );
          })}
        </ol>
      )}
    </Card>
  );
}

function CalendarWidget() {
  const t = todayKey();
  const items = useLive(() => calendarItems(addDays(t, -45), addDays(t, 75)), []) || [];
  const marks: Record<string, string[]> = {};
  for (const i of items) (marks[i.date] ||= []).push(i.color || '');
  return <Card variant="veil" eyebrow="This month" title="Calendar" actions={<a class="btn btn--quiet btn--sm" href="#/calendar">Open</a>}><MiniCalendar onPick={(d) => navigate('calendar', { date: d, view: 'day' })} marks={marks} /></Card>;
}

const SOURCE_LABELS: Record<string, { label: string; mod: string }> = {
  tasks: { label: 'Tasks', mod: 'tasks' }, assignments: { label: 'Assignments', mod: 'academic' }, exams: { label: 'Exams', mod: 'academic' },
  events: { label: 'Events', mod: 'calendar' }, projects: { label: 'Projects', mod: 'tasks' }, org: { label: 'Organization', mod: 'org' },
};

function Deadlines() {
  const p = useSignal(prefs);
  const items = useLive(() => deadlines(p.deadlineSources, p.deadlineHorizonDays), [p.deadlineSources.join(), p.deadlineHorizonDays]) || [];
  const avail = Object.entries(SOURCE_LABELS).filter(([, v]) => isEnabled(v.mod));
  const today = todayKey();
  return (
    <Card eyebrow="On the horizon" title={<h3 class="card__title">Upcoming <em>deadlines</em></h3>} actions={
      <select class="select" aria-label="How far ahead" style={{ width: 'auto' }} value={p.deadlineHorizonDays} onChange={(e) => setPrefs({ deadlineHorizonDays: Number((e.target as HTMLSelectElement).value) })}>
        <option value={7}>Next 7 days</option><option value={14}>Next 14 days</option><option value={30}>Next 30 days</option><option value={90}>Next 90 days</option>
      </select>}>
      {avail.length > 1 && (
        <div class="hstack" style={{ gap: 6, marginBottom: 12 }} role="group" aria-label="Show deadlines from">
          {avail.map(([k, v]) => {
            const on = p.deadlineSources.includes(k);
            return <button class="chip chip--btn" aria-pressed={on} onClick={() => setPrefs({ deadlineSources: on ? p.deadlineSources.filter((x) => x !== k) : [...p.deadlineSources, k] })}>{v.label}</button>;
          })}
        </div>
      )}
      {!items.length ? <Empty small title="A clear horizon" text="Due dates from the modules you choose will appear here." /> : (
        <div class="ledger">
          {items.slice(0, 8).map((i) => (
            <button class="ledger__row" onClick={() => navigate(i.route.split('?')[0], Object.fromEntries(new URLSearchParams(i.route.split('?')[1] || '')))}>
              <span class="ledger__date"><b>{Number(i.date.slice(8))}</b><small>{fmtShort(i.date).replace(/\d+/g, '').trim()}</small></span>
              <span class="ledger__main"><span class="ledger__title">{i.title}</span><span class="row__meta"><span class="dot" style={{ background: i.color || 'var(--accent)' }} />{i.sourceLabel}{i.time ? ' · ' + fmtTime(i.time) : ''}</span></span>
              <span class="ledger__lead" aria-hidden="true" />
              <span class={'ledger__when ' + (i.date < today ? 'badge-high' : '')}>{i.date < today ? 'overdue' : relDay(i.date)}</span>
            </button>
          ))}
        </div>
      )}
    </Card>
  );
}

function Progress() {
  useSignal(moduleState);
  const ws = prefs.value.weekStart;
  const data = useLive(async () => {
    const out: { label: string; value: number; max: number; text: string; href: string }[] = [];
    if (isEnabled('goals')) for (const g of (await table('goals').toArray()).filter((g) => !g.archived && g.status !== 'done').slice(0, 4)) {
      const pr = goalProgress(g);
      if (pr.percent != null) out.push({ label: g.title, value: pr.percent, max: 100, text: pr.text, href: `goals?open=${g.id}` });
    }
    if (isEnabled('habits')) {
      const hs = (await table('habits').toArray()).filter((h) => !h.archived);
      if (hs.length) {
        const start = startOfWeek(todayKey(), ws);
        const days = Array.from({ length: 7 }, (_, i) => addDays(start, i)).filter((d) => d <= todayKey());
        const checks = await table('habitChecks').where('date').between(start, todayKey(), true, true).toArray();
        let due = 0, done = 0;
        for (const h of hs) {
          if (h.freq === 'weekly') { due += h.timesPerWeek || 1; done += Math.min(h.timesPerWeek || 1, checks.filter((c) => c.habitId === h.id).length); continue; }
          for (const d of days) if (isDue(h as any, d)) { due++; if (checks.some((c) => c.habitId === h.id && c.date === d)) done++; }
        }
        if (due) out.push({ label: 'Habits this week', value: done, max: due, text: `${done} of ${due}`, href: 'habits' });
      }
    }
    if (isEnabled('tasks')) for (const p of (await table('projects').toArray()).filter((p) => p.status !== 'done' && (!p.orgId || isEnabled('org'))).slice(0, 3)) {
      const ms = p.milestones || [];
      if (ms.length) out.push({ label: p.title, value: ms.filter((m: any) => m.done).length, max: ms.length, text: `${ms.filter((m: any) => m.done).length}/${ms.length} milestones`, href: p.orgId ? `org/projects?open=${p.id}` : `tasks/projects?open=${p.id}` });
    }
    if (isEnabled('academic')) {
      const as = await table('assignments').toArray();
      const month = monthKey(todayKey());
      const inMonth = as.filter((a) => a.due && monthKey(a.due) === month);
      if (inMonth.length) out.push({ label: 'Assignments this month', value: inMonth.filter((a) => a.done).length, max: inMonth.length, text: `${inMonth.filter((a) => a.done).length} of ${inMonth.length}`, href: 'academic/assignments' });
    }
    return out;
  }, [ws]) || [];
  return (
    <Card variant="plain" eyebrow="Becoming" title="Progress">
      {!data.length ? <Empty small title="Nothing to measure yet" text="Goals, habits, projects and assignments appear here once they exist." /> : (
        <div class="progress-list">
          {data.map((d) => (
            <a href={`#/${d.href}`} class="progress-item">
              <span class="progress-item__label">{d.label}</span>
              <span class="progress-item__value">{d.text}</span>
              <span class="bar"><i style={{ width: `${Math.min(100, (d.value / d.max) * 100)}%` }} /></span>
            </a>
          ))}
        </div>
      )}
    </Card>
  );
}

function HabitsToday() {
  const today = todayKey();
  const data = useLive(async () => {
    const hs = (await table('habits').toArray()).filter((h) => !h.archived && isDue(h as any, today));
    const checks = await table('habitChecks').where('date').equals(today).toArray();
    const all = await table('habitChecks').toArray();
    return hs.map((h) => ({ h, done: checks.some((c) => c.habitId === h.id), streak: currentStreak(h as any, new Set(all.filter((c) => c.habitId === h.id).map((c) => c.date)), today, prefs.value.weekStart) }));
  }, [today]) || [];
  const doneN = data.filter((d) => d.done).length;
  return (
    <Card variant="veil" eyebrow={data.length ? `${doneN} of ${data.length} today` : 'Rituals'} title="Habits" actions={<a class="btn btn--quiet btn--sm" href="#/habits">All</a>}>
      {!data.length ? <Empty small title="No habits due today" /> : (
        <div class="habit-pills">
          {data.map(({ h, done, streak }) => (
            <label class={'habit-pill' + (done ? ' on' : '')}>
              <input type="checkbox" class="tick" checked={done} onChange={() => toggleCheck(h.id, today)} />
              <span class="grow">{h.name}</span>
              {streak > 0 && <span class="habit-pill__streak num">{streak}<small>{h.freq === 'weekly' ? 'wk' : 'd'}</small></span>}
            </label>
          ))}
        </div>
      )}
    </Card>
  );
}

function RecentNotes() {
  const notes = useLive(() => table('notes').orderBy('updatedAt').reverse().filter((n) => !n.archived).limit(4).toArray(), []) || [];
  return (
    <Card variant="plain" eyebrow="From the vault" title="Recent notes" actions={<a class="btn btn--quiet btn--sm" href="#/vault">{moduleName('vault')}</a>}>
      {!notes.length ? <Empty small title="No notes yet" action={<button class="link" onClick={() => quickNew('vault')}>Write the first one</button>} /> : (
        <div class="index-cards">{notes.map((n, i) => (
          <button class="index-card" style={{ '--tilt': `${[-0.8, 0.6, -0.4, 0.9][i % 4]}deg` } as any} onClick={() => navigate('vault', { open: n.id })}>
            <span class="index-card__title">{n.title || 'Untitled note'}</span>
            <span class="index-card__text">{plainText(n.body, 110) || '—'}</span>
            <span class="index-card__date">{relDay(n.updatedAt.slice(0, 10))}</span>
          </button>
        ))}</div>
      )}
    </Card>
  );
}

function RecentMaterials() {
  const mats = useLive(() => table('materials').orderBy('createdAt').reverse().limit(5).toArray(), []) || [];
  const classes = useLive(() => table('classes').toArray(), []) || [];
  return (
    <Card variant="plain" eyebrow="The archive" title="Recent materials" actions={<a class="btn btn--quiet btn--sm" href="#/academic/materials">Library</a>}>
      {!mats.length ? <Empty small title="No study materials yet" action={<button class="link" onClick={() => quickNew('academic/materials')}>Upload something</button>} /> : (
        <div class="list">{mats.map((m) => (
          <div class="row row--click" onClick={() => navigate('academic/materials', { open: m.id })}>
            <KindBadge kind={m.kind} name={m.fileName} />
            <div class="row__main"><div class="row__title">{m.name}</div><div class="row__meta">{classes.find((c) => c.id === m.classId)?.name || 'Unfiled'} · {relDay(m.createdAt.slice(0, 10))}</div></div>
          </div>
        ))}</div>
      )}
    </Card>
  );
}

function ExamCountdowns() {
  useTick(60000);
  const today = todayKey();
  const exams = useLive(() => table('exams').where('date').aboveOrEqual(today).sortBy('date'), [today]) || [];
  const classes = useLive(() => table('classes').toArray(), []) || [];
  const next = exams[0];
  const days = next ? Math.round((new Date(next.date + 'T00:00').getTime() - new Date(today + 'T00:00').getTime()) / 86400000) : 0;
  return (
    <Card eyebrow="Counting down" title="Exams">
      {!next ? <Empty small title="No exams ahead" /> : (
        <div class="countdown" onClick={() => navigate('academic/exams', { open: next.id })} role="button" tabIndex={0}>
          <span class="countdown__n">{days}</span>
          <span class="countdown__unit">{days === 1 ? 'day' : 'days'} until</span>
          <span class="countdown__title">{next.title}</span>
          <span class="row__meta"><span class="dot" style={{ background: classes.find((c) => c.id === next.classId)?.color }} />{fmtShort(next.date)}</span>
          {exams.length > 1 && <div class="countdown__more">{exams.slice(1, 4).map((e) => <div class="spread small"><span class="ellipsis">{e.title}</span><span class="muted num">{countdown(e.date, e.time)}</span></div>)}</div>}
        </div>
      )}
    </Card>
  );
}

function BudgetWidget() {
  const month = monthKey(todayKey());
  const d = useLive(async () => {
    const ex = await table('expenses').where('date').startsWith(month).toArray();
    const spent = ex.reduce((s, e) => s + (e.amount || 0), 0);
    const budgets = await table('budgets').toArray();
    const total = budgets.find((b) => !b.categoryId && b.month === month) || budgets.find((b) => !b.categoryId && b.month === 'default');
    return { spent, count: ex.length, budget: total?.amount ?? null };
  }, [month]);
  if (!d) return null;
  return (
    <Card variant="veil" eyebrow="This month" title="Spending" actions={<a class="btn btn--quiet btn--sm" href="#/finance">Finance</a>}>
      {!d.count && d.budget == null ? <Empty small title="Nothing spent yet" action={<button class="link" onClick={() => quickNew('finance')}>Add an expense</button>} /> : (
        <div class="stack-sm">
          <div class="stat"><span class="stat__value">{fmtMoney(d.spent)}</span><span class="stat__label">{d.count} expense{d.count === 1 ? '' : 's'}</span></div>
          {d.budget != null && <><div class="bar"><i style={{ width: `${Math.min(100, (d.spent / Math.max(1, d.budget)) * 100)}%`, background: d.spent > d.budget ? 'var(--danger)' : undefined }} /></div>
            <div class="small muted">{d.spent <= d.budget ? `${fmtMoney(d.budget - d.spent)} left of ${fmtMoney(d.budget)}` : `${fmtMoney(d.spent - d.budget)} over the ${fmtMoney(d.budget)} budget`}</div></>}
        </div>
      )}
    </Card>
  );
}
