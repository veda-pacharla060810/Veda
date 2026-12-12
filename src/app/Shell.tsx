import { Suspense } from 'preact/compat';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { useSignal } from '../lib/signal';
import { useRoute, navigate } from '../lib/router';
import { prefs, uiGet, uiSet, setPrefs } from '../data/prefs';
import { MODULES, moduleState, enabledModules, moduleName, isEnabled, SettingsPage } from './registry';
import { Icon } from '../components/Icon';
import { Button, Toasts, ConfirmHost, toast } from '../components/ui';
import { globalSearch, type SearchHit } from './providers';
import { THEMES } from './themes';
import { useStorageEstimate } from './storage';
import { fmtBytes } from '../domain/format';
import { startReminders } from './reminders';
import { LightVeil } from './Atmosphere';

export const QUICK_ACTIONS = [
  { id: 'task', label: 'Task', icon: 'tasks', mod: 'tasks', route: 'tasks' },
  { id: 'event', label: 'Event', icon: 'calendar', mod: 'calendar', route: 'calendar' },
  { id: 'schedule', label: 'Schedule entry', icon: 'planner', mod: 'planner', route: 'planner' },
  { id: 'expense', label: 'Expense', icon: 'finance', mod: 'finance', route: 'finance' },
  { id: 'note', label: 'Note', icon: 'vault', mod: 'vault', route: 'vault' },
  { id: 'goal', label: 'Goal', icon: 'goals', mod: 'goals', route: 'goals' },
  { id: 'habit', label: 'Habit', icon: 'habits', mod: 'habits', route: 'habits' },
  { id: 'journal', label: 'Journal entry', icon: 'journal', mod: 'journal', route: 'journal' },
  { id: 'assignment', label: 'Assignment', icon: 'academic', mod: 'academic', route: 'academic/assignments' },
  { id: 'exam', label: 'Exam', icon: 'academic', mod: 'academic', route: 'academic/exams' },
  { id: 'material', label: 'Study material', icon: 'upload', mod: 'academic', route: 'academic/materials' },
];
export const quickNew = (route: string) => navigate(route, { new: String(Date.now()) });

export function Shell() {
  useSignal(moduleState);
  useSignal(prefs);
  const r = useRoute();
  const [collapsed, setCollapsed] = useState<boolean>(uiGet('railCollapsed', false));
  const [mobileOpen, setMobileOpen] = useState(false);
  const [palette, setPalette] = useState(false);
  const [newMenu, setNewMenu] = useState(false);
  const current = r.parts[0] || 'dashboard';

  useEffect(() => setMobileOpen(false), [r.raw]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette((p) => !p); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => startReminders(), []);

  const mod = MODULES.find((m) => m.id === current);
  let page: ComponentChildren;
  if (current === 'settings') page = <SettingsPage />;
  else if (mod && isEnabled(mod.id)) page = <mod.component />;
  else if (mod) page = <DisabledModule id={mod.id} />;
  else page = <NotFound />;

  const groups = ['Home', 'Plan', 'Grow', 'Record', 'Manage', 'Know', 'Insights'];
  const mods = enabledModules();
  const bar = prefs.value.mobileBar.filter((id) => isEnabled(id)).slice(0, 4);
  const quick = QUICK_ACTIONS.filter((q) => isEnabled(q.mod));

  return (
    <>
      <a href="#main" class="skip-link" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus(); }}>Skip to content</a>
      <div class="app">
        {mobileOpen && <div class="scrim" onClick={() => setMobileOpen(false)} />}
        <nav class="rail" aria-label="Modules" data-collapsed={collapsed} data-pinned={!collapsed && uiGet('railPinned', false)} data-open={mobileOpen}>
          <a href="#/" class="brand" aria-label="VEDA Command Center, home">
            <span class="brand__name">VEDA</span>
            <span class="brand__sub">COMMAND CENTER</span>
            <span class="brand__mark" aria-hidden="true">V</span>
          </a>
          <div class="nav">
            {groups.map((g) => {
              const items = mods.filter((m) => m.group === g);
              if (!items.length) return null;
              return (
                <>
                  {g !== 'Home' && <div class="nav__group">{g}</div>}
                  {items.map((m) => (
                    <a href={`#/${m.id === 'dashboard' ? '' : m.id}`} class="nav__item" aria-current={current === m.id ? 'page' : undefined} title={moduleName(m.id)}>
                      <Icon name={m.icon} /><span class="nav__label">{moduleName(m.id)}</span>
                    </a>
                  ))}
                </>
              );
            })}
          </div>
          <div class="rail__foot">
            <StorageMeter />
            <a href="#/settings" class="nav__item" aria-current={current === 'settings' ? 'page' : undefined} title="Settings"><Icon name="settings" /><span class="nav__label">Settings</span></a>
            <button class="nav__item" style={{ border: 0, background: 'none', cursor: 'pointer', width: '100%' }} onClick={() => { setCollapsed(!collapsed); uiSet('railCollapsed', !collapsed); uiSet('railPinned', collapsed); }} title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
              <Icon name={collapsed ? 'chevR' : 'chevL'} /><span class="nav__label">Collapse</span>
            </button>
          </div>
        </nav>

        <div class="main">
          <header class="topbar">
            <Button variant="quiet" iconOnly icon="menu" label="Open menu" class="mobile-only" onClick={() => setMobileOpen(true)} />
            <button class="topbar__search" onClick={() => setPalette(true)} aria-label="Search or run a command">
              <Icon name="search" /><span>Search, or go anywhere…</span><span class="kbd topbar__kbd">{/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl'} K</span>
            </button>
            <div style={{ position: 'relative', marginLeft: 'auto' }}>
              {!!quick.length && <Button icon="plus" onClick={() => setNewMenu(!newMenu)} aria-haspopup="menu" aria-expanded={newMenu}><span class="topbar__new-label">Create</span></Button>}
              {newMenu && <QuickMenu items={quick} onClose={() => setNewMenu(false)} />}
            </div>
          </header>
          <main id="main" tabIndex={-1} class="page" style={{ outline: 'none' }}>
            <Suspense fallback={<div class="muted it" style={{ padding: 40, fontSize: 20 }}>Opening…</div>}><div class="page-enter" key={r.parts.slice(0, 2).join('/') || 'home'}>{page}</div></Suspense>
          </main>
        </div>
      </div>

      <nav class="mbar" aria-label="Quick navigation">
        {bar.map((id) => {
          const m = MODULES.find((x) => x.id === id)!;
          return <a href={`#/${id === 'dashboard' ? '' : id}`} aria-current={current === id ? 'page' : undefined}><Icon name={m.icon} />{moduleName(id).split(' ')[0]}</a>;
        })}
        <button onClick={() => setMobileOpen(true)}><Icon name="more" />More</button>
      </nav>
      {!!quick.length && <button class="fab" aria-label="Create new" onClick={() => setNewMenu(true)}><Icon name="plus" /></button>}

      <LightVeil />
      {palette && <Palette onClose={() => setPalette(false)} />}
      <Toasts />
      <ConfirmHost />
      <style>{`.mobile-only{display:none}@media(max-width:767px){.mobile-only{display:inline-flex}}`}</style>
    </>
  );
}

function QuickMenu({ items, onClose }: { items: typeof QUICK_ACTIONS; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const off = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && onClose();
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    setTimeout(() => document.addEventListener('mousedown', off), 0);
    document.addEventListener('keydown', esc);
    (ref.current?.querySelector('button') as HTMLElement)?.focus();
    return () => { document.removeEventListener('mousedown', off); document.removeEventListener('keydown', esc); };
  }, []);
  return (
    <div class="menu" role="menu" ref={ref} style={{ right: 0, top: 46, position: window.innerWidth < 768 ? 'fixed' : 'absolute', ...(window.innerWidth < 768 ? { right: 16, top: 'auto', bottom: 150 } : {}) }}>
      {items.map((q) => <button role="menuitem" onClick={() => { onClose(); quickNew(q.route); }}><Icon name={q.icon} />{q.label}</button>)}
    </div>
  );
}

function StorageMeter() {
  const est = useStorageEstimate();
  if (!est || !est.quota) return null;
  const pct = (est.usage / est.quota) * 100;
  return (
    <a href="#/settings?tab=data" class="rail__meter" style={{ textDecoration: 'none', color: 'inherit' }} title={`Storage used: ${fmtBytes(est.usage)} of ${fmtBytes(est.quota)}`}>
      <span class="rail__meter-text">{fmtBytes(est.usage)} stored on this device</span>
      <div class={'bar' + (pct > 80 ? ' bar--over' : '')}><i style={{ width: Math.max(2, pct) + '%' }} /></div>
    </a>
  );
}

function DisabledModule({ id }: { id: string }) {
  return (
    <div class="card" style={{ maxWidth: 560, margin: '40px auto' }}>
      <h2 style={{ marginBottom: 8 }}>{moduleName(id)} is turned off</h2>
      <p class="muted">Its data is safe. Turn it back on to use it again.</p>
      <div class="hstack" style={{ marginTop: 16 }}>
        <Button variant="primary" onClick={async () => { const { setModuleState } = await import('./registry'); await setModuleState({ enabled: { ...moduleState.value.enabled, [id]: true } }); toast(`${moduleName(id)} turned on`); }}>Turn on</Button>
        <a class="btn" href="#/">Back to dashboard</a>
      </div>
    </div>
  );
}

function NotFound() {
  return (
    <div class="card" style={{ maxWidth: 520, margin: '40px auto' }}>
      <h2>Page not found</h2>
      <p class="muted">That address doesn't match any part of VEDA.</p>
      <a class="btn btn--primary" href="#/">Go to dashboard</a>
    </div>
  );
}

/* ───────── Command palette ───────── */
type Cmd = { group: string; label: string; icon: string; run: () => void; sub?: string };

function Palette({ onClose }: { onClose: () => void }) {
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [sel, setSel] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let alive = true;
    const id = setTimeout(() => globalSearch(q).then((h) => alive && setHits(h)), 120);
    return () => { alive = false; clearTimeout(id); };
  }, [q]);
  useEffect(() => setSel(0), [q, hits.length]);

  const go = (path: string) => () => { navigate(path); onClose(); };
  const cmds: Cmd[] = [
    ...enabledModules().map((m) => ({ group: 'Go to', label: moduleName(m.id), icon: m.icon, run: go(m.id === 'dashboard' ? '' : m.id) })),
    { group: 'Go to', label: 'Settings', icon: 'settings', run: go('settings') },
    ...QUICK_ACTIONS.filter((a) => isEnabled(a.mod)).map((a) => ({ group: 'Create', label: `New ${a.label.toLowerCase()}`, icon: 'plus', run: () => { quickNew(a.route); onClose(); } })),
    ...THEMES.map((t) => ({ group: 'Theme', label: `Switch to ${t.name}`, icon: 'sun', run: () => { setPrefs({ theme: t.id, appearance: t.dark ? 'dark' : 'light' }); onClose(); } })),
    { group: 'Data', label: 'Export a backup', icon: 'download', run: go('settings?tab=data') },
  ];
  const needle = q.trim().toLowerCase();
  const filtered = needle ? cmds.filter((c) => c.label.toLowerCase().includes(needle)) : cmds.filter((c) => c.group !== 'Theme').slice(0, 14);
  const all: Cmd[] = [...hits.map((h) => ({ group: 'Results', label: h.title, sub: h.sub, icon: h.icon, run: go(h.route) })), ...filtered];

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(all.length - 1, s + 1)); }
    if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
    if (e.key === 'Enter' && all[sel]) { e.preventDefault(); all[sel].run(); }
    if (e.key === 'Escape') onClose();
  };
  useEffect(() => { listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }); }, [sel]);
  let lastGroup = '';
  return (
    <div class="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div class="palette" role="dialog" aria-modal="true" aria-label="Command palette">
        <input class="palette__input" autoFocus placeholder="Search everything, or type a command…" value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} onKeyDown={onKey}
          role="combobox" aria-expanded="true" aria-controls="palette-list" aria-activedescendant={`pi-${sel}`} />
        <div class="palette__list" id="palette-list" role="listbox" ref={listRef}>
          {!all.length && <div class="muted small" style={{ padding: 16 }}>{needle.length < 2 ? 'Type at least two letters to search.' : 'Nothing matches.'}</div>}
          {all.map((c, i) => {
            const head = c.group !== lastGroup ? <div class="palette__group">{c.group}</div> : null;
            lastGroup = c.group;
            return (
              <>
                {head}
                <button id={`pi-${i}`} role="option" class="palette__item" aria-selected={i === sel} onMouseEnter={() => setSel(i)} onClick={c.run}>
                  <Icon name={c.icon} /><span class="ellipsis">{c.label}</span>{c.sub && <small>{c.sub}</small>}
                </button>
              </>
            );
          })}
        </div>
      </div>
    </div>
  );
}
