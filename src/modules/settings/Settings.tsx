import { useEffect, useState } from 'preact/hooks';
import { useSignal } from '../../lib/signal';
import { useRoute, navigate } from '../../lib/router';
import { prefs, setPrefs, DEFAULT_PREFS } from '../../data/prefs';
import { db, table, TABLE_NAMES, type TableName } from '../../data/db';
import { MODULES, moduleState, setModuleState, moduleName } from '../../app/registry';
import { THEMES, contrast, resolvedTheme } from '../../app/themes';
import { exportBackup, readBackup, applyBackup, backupFileName, BackupError, type ImportPreview } from '../../data/backup';
import { downloadBlob } from '../../data/files';
import { useStorageEstimate, requestPersistence } from '../../app/storage';
import { saveLayout, DEFAULT_LAYOUT } from '../dashboard/meta';
import { CURRENCIES } from '../../domain/money';
import { fmtBytes, fmtDate } from '../../domain/format';
import { useLive } from '../../lib/hooks';
import { Button, Card, Modal, PageHead, Tabs, Seg, confirmDialog, toast, errorToast } from '../../components/ui';
import { Icon } from '../../components/Icon';

type Tab = 'appearance' | 'layout' | 'modules' | 'data' | 'accessibility' | 'privacy';
const TABS: { id: Tab; label: string }[] = [
  { id: 'appearance', label: 'Appearance' }, { id: 'layout', label: 'Layout & region' }, { id: 'modules', label: 'Modules' },
  { id: 'data', label: 'Data & backup' }, { id: 'accessibility', label: 'Accessibility' }, { id: 'privacy', label: 'Privacy' },
];

export default function Settings() {
  const r = useRoute();
  const tab = (TABS.find((t) => t.id === r.query.tab)?.id || 'appearance') as Tab;
  return (
    <div>
      <PageHead title="Settings" />
      <Tabs tabs={TABS} value={tab} onChange={(v) => navigate('settings', { tab: v })} label="Settings sections" />
      <Card variant="plain">
        {tab === 'appearance' && <Appearance />}
        {tab === 'layout' && <Layout />}
        {tab === 'modules' && <Modules />}
        {tab === 'data' && <Data />}
        {tab === 'accessibility' && <Accessibility />}
        {tab === 'privacy' && <Privacy />}
      </Card>
    </div>
  );
}

function Section({ title, text, children }: { title: string; text?: string; children: any }) {
  return <div class="set-section"><div><h3>{title}</h3>{text && <p class="muted">{text}</p>}</div><div class="stack-sm">{children}</div></div>;
}

/* ───────── Appearance ───────── */
function Appearance() {
  const p = useSignal(prefs);
  const t = resolvedTheme();
  const custom = p.custom || {};
  const setCustom = (k: string, v: string | undefined) => setPrefs({ custom: { ...custom, [k]: v } });
  const accentContrast = contrast(t.accentStrong, t.onAccent);
  const textContrast = contrast(t.ink, t.bg);
  return (
    <>
      <Section title="Theme" text="Pink Neo is the original VEDA palette. The sunlight and floating dust stay with every theme.">
        <div class="grid-auto" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))' }}>
          {THEMES.map((th) => (
            <button class="theme-swatch" aria-pressed={p.theme === th.id} onClick={() => setPrefs({ theme: th.id, appearance: th.dark ? 'dark' : p.appearance === 'dark' ? 'light' : p.appearance })}>
              <span class="theme-swatch__art" style={{ background: `linear-gradient(135deg, ${th.sun} 0%, ${th.bg} 45%, ${th.bg2} 100%)` }}><i style={{ background: th.surface }} /><b style={{ background: th.accentStrong }} /></span>
              <span class="theme-swatch__name">{th.name}{th.id === 'pink-neo' && <span class="muted xs"> · default</span>}</span>
              <span class="xs muted" style={{ padding: '0 4px 4px' }}>{th.description}</span>
            </button>
          ))}
        </div>
      </Section>
      <Section title="Light and dark" text="Auto follows your device setting. In dark mode the window light becomes a dimmer late-afternoon beam.">
        <Seg value={p.appearance} onChange={(v) => setPrefs({ appearance: v })} label="Appearance" options={[{ id: 'light', label: 'Light' }, { id: 'dark', label: 'Dark' }, { id: 'auto', label: 'Auto' }]} />
      </Section>
      <Section title="Your own colours" text="Override the theme's accent, background, card surface and text colours.">
        {([['accent', 'Accent', t.accentStrong], ['bg', 'Background', t.bg], ['surface', 'Cards and surfaces', t.surface], ['ink', 'Text', t.ink]] as const).map(([k, label, cur]) => (
          <div class="hstack">
            <input type="color" class="input" aria-label={label} value={(custom as any)[k] || cur} onInput={(e) => setCustom(k, (e.target as HTMLInputElement).value)} />
            <span style={{ minWidth: 150 }}>{label}</span>
            {(custom as any)[k] && <Button size="sm" variant="quiet" onClick={() => setCustom(k, undefined)}>Reset</Button>}
          </div>
        ))}
        {(accentContrast < 4.5 || textContrast < 4.5) && <div class="notice">Contrast warning: {textContrast < 4.5 && `text on background is ${textContrast.toFixed(1)}:1`}{textContrast < 4.5 && accentContrast < 4.5 && '; '}{accentContrast < 4.5 && `button text is ${accentContrast.toFixed(1)}:1`}. Aim for at least 4.5:1 so text stays easy to read.</div>}
        {Object.values(custom).some(Boolean) && <div><Button size="sm" onClick={() => setPrefs({ custom: {} })}>Reset all custom colours</Button></div>}
      </Section>
      <Section title="Atmosphere" text="The window light and dust are part of VEDA and can't be removed, but you can soften them.">
        <Seg value={p.atmosphere} onChange={(v) => setPrefs({ atmosphere: v })} label="Atmosphere intensity" options={[{ id: 'soft', label: 'Soft' }, { id: 'standard', label: 'Standard' }]} />
      </Section>
    </>
  );
}

/* ───────── Layout & region ───────── */
function Layout() {
  const p = useSignal(prefs);
  const ms = useSignal(moduleState);
  const sel = (label: string, value: any, onChange: (v: string) => void, opts: [any, string][]) => (
    <div class="field" style={{ maxWidth: 320 }}><label>{label}</label><select class="select" value={value} onChange={(e) => onChange((e.target as HTMLSelectElement).value)}>{opts.map(([v, l]) => <option value={v}>{l}</option>)}</select></div>
  );
  return (
    <>
      <Section title="Your name and greeting" text="Optional. Used only for the dashboard greeting.">
        <div class="field" style={{ maxWidth: 320 }}><label for="s-name">Name</label><input id="s-name" class="input" value={p.name} onInput={(e) => setPrefs({ name: (e.target as HTMLInputElement).value })} /></div>
        <div class="field" style={{ maxWidth: 520 }}><label for="s-msg">Personal message</label><input id="s-msg" class="input" value={p.greetingMessage} onInput={(e) => setPrefs({ greetingMessage: (e.target as HTMLInputElement).value })} /></div>
      </Section>
      <Section title="Date and time">
        {sel('Date format', p.dateFormat, (v) => setPrefs({ dateFormat: v as any }), [['DMY', '31/12/2027'], ['MDY', '12/31/2027'], ['YMD', '2027-12-31']])}
        {sel('Time format', p.timeFormat, (v) => setPrefs({ timeFormat: v as any }), [['12', '12-hour'], ['24', '24-hour']])}
        {sel('First day of the week', p.weekStart, (v) => setPrefs({ weekStart: Number(v) as any }), [[1, 'Monday'], [0, 'Sunday'], [6, 'Saturday']])}
      </Section>
      <Section title="Currency" text="Used by Finance. Changing it relabels amounts; it does not convert them.">
        {sel('Currency', p.currency, (v) => setPrefs({ currency: v }), [['', 'Not set'], ...CURRENCIES.map((c) => [c.code, c.code] as [string, string])])}
      </Section>
      <Section title="Density" text="How much space surrounds content.">
        <Seg value={p.density} onChange={(v) => setPrefs({ density: v })} label="Density" options={[{ id: 'comfortable', label: 'Comfortable' }, { id: 'balanced', label: 'Balanced' }, { id: 'compact', label: 'Compact' }]} />
      </Section>
      <Section title="Dashboard" text="Add, hide, resize and reorder widgets with “Edit layout” on the dashboard.">
        <div class="hstack"><a class="btn" href="#/">Open dashboard</a><Button onClick={async () => { if (await confirmDialog({ title: 'Reset the dashboard layout?', message: 'Widget order, sizes and visibility go back to the default. No data is affected.', confirm: 'Reset' })) { await saveLayout(DEFAULT_LAYOUT); toast('Dashboard layout reset'); } }}>Reset layout</Button></div>
      </Section>
      <Section title="Phone navigation bar" text="Choose up to four modules for the bottom bar on phones. Everything else is under “More”.">
        <div class="hstack" style={{ gap: 6 }}>{MODULES.filter((m) => ms.enabled[m.id] || m.alwaysOn).map((m) => {
          const on = p.mobileBar.includes(m.id);
          return <button class="chip chip--btn" aria-pressed={on} disabled={!on && p.mobileBar.length >= 4} onClick={() => setPrefs({ mobileBar: on ? p.mobileBar.filter((x) => x !== m.id) : [...p.mobileBar, m.id] })}>{moduleName(m.id)}</button>;
        })}</div>
      </Section>
    </>
  );
}

/* ───────── Modules ───────── */
function Modules() {
  const ms = useSignal(moduleState);
  const counts = useLive(async () => {
    const out: Record<string, number> = {};
    for (const m of MODULES) { let n = 0; for (const t of m.tables) n += await table(t).count(); out[m.id] = n; }
    return out;
  }, []) || {};
  const order = ms.order.map((id) => MODULES.find((m) => m.id === id)!).filter(Boolean);
  const move = (i: number, dir: -1 | 1) => { const o = [...ms.order]; const j = i + dir; if (j < 0 || j >= o.length) return; [o[i], o[j]] = [o[j], o[i]]; setModuleState({ order: o }); };
  return (
    <>
      <Section title="Your modules" text="Turning a module off hides it from navigation, the dashboard, search and deadlines. Its data is always kept and returns when you turn it back on.">
        {order.map((m, i) => (
          <div class="mod-row">
            <Icon name={m.icon} />
            <div class="grow" style={{ minWidth: 0 }}>
              {m.renamable ? <input class="input" style={{ maxWidth: 280, minHeight: 34 }} aria-label={`Name for ${m.name}`} value={ms.names[m.id] ?? ''} placeholder={m.name}
                onChange={(e) => setModuleState({ names: { ...ms.names, [m.id]: (e.target as HTMLInputElement).value.trim() || undefined as any } })} /> : <b>{m.name}</b>}
              <div class="xs muted" style={{ marginTop: 4 }}>{m.description}{counts[m.id] ? ` · ${counts[m.id]} record${counts[m.id] === 1 ? '' : 's'} stored` : ''}</div>
            </div>
            <Button size="sm" variant="quiet" iconOnly icon="arrowUp" label="Move up" disabled={i === 0} onClick={() => move(i, -1)} />
            <Button size="sm" variant="quiet" iconOnly icon="arrowDown" label="Move down" disabled={i === order.length - 1} onClick={() => move(i, 1)} />
            <label class="switch" title={m.alwaysOn ? 'Always on' : ms.enabled[m.id] ? 'Turn off' : 'Turn on'}>
              <input type="checkbox" role="switch" aria-label={`${moduleName(m.id)} ${ms.enabled[m.id] ? 'on' : 'off'}`} checked={!!ms.enabled[m.id] || m.alwaysOn} disabled={m.alwaysOn}
                onChange={(e) => { const on = (e.target as HTMLInputElement).checked; setModuleState({ enabled: { ...ms.enabled, [m.id]: on } }); toast(on ? `${moduleName(m.id)} turned on` : `${moduleName(m.id)} turned off — its data is kept`); }} />
            </label>
          </div>
        ))}
      </Section>
    </>
  );
}

/* ───────── Data & backup ───────── */
function Data() {
  const p = useSignal(prefs);
  const est = useStorageEstimate();
  const [busy, setBusy] = useState('');
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [clearMod, setClearMod] = useState('');
  const fileCount = useLive(() => table('files').count(), []) || 0;
  const doExport = async (tables?: TableName[], files = true, name?: string) => {
    setBusy('export');
    try {
      const blob = await exportBackup(tables, files);
      downloadBlob(blob, name || backupFileName());
      toast('Backup downloaded. Keep it somewhere safe — it contains your private data.');
    } catch (e) { errorToast(e, 'Export failed'); } finally { setBusy(''); }
  };
  const onImport = async (f: File) => {
    setBusy('import');
    try { setPreview(await readBackup(f)); } catch (e: any) { toast(e instanceof BackupError ? e.message : `Could not read that file: ${e?.message || e}`, { kind: 'error', ms: 9000 }); } finally { setBusy(''); }
  };
  const clearModule = async () => {
    const m = MODULES.find((x) => x.id === clearMod);
    if (!m) return;
    if (!(await confirmDialog({ title: `Delete all ${moduleName(m.id)} data?`, message: 'This permanently deletes every record in this module on this device. Export a backup first if you might want it later.', confirm: 'Delete module data', danger: true, typeToConfirm: moduleName(m.id) }))) return;
    await (db as any).transaction('rw', m.tables.map((t) => table(t)), async () => { for (const t of m.tables) await table(t).clear(); });
    toast(`${moduleName(m.id)} data deleted`);
    setClearMod('');
  };
  const clearAll = async () => {
    if (!(await confirmDialog({ title: 'Delete everything in VEDA?', message: 'Every record, photo, file and setting on this device will be permanently deleted and VEDA will start fresh. This cannot be undone.', confirm: 'Delete everything', danger: true, typeToConfirm: 'DELETE EVERYTHING' }))) return;
    await (db as any).transaction('rw', TABLE_NAMES.map((t) => table(t)), async () => { for (const t of TABLE_NAMES) await table(t).clear(); });
    for (const k of Object.keys(localStorage)) if (k.startsWith('veda.')) localStorage.removeItem(k);
    location.hash = '#/';
    location.reload();
  };
  return (
    <>
      <div class="notice notice--info" style={{ marginBottom: 8 }}>
        <b>Where your data lives:</b> only in this browser on this device. It is not uploaded anywhere, does not sync between devices or browsers, and can be lost if you clear your browser's site data. Export a backup regularly and keep it somewhere safe.
      </div>
      <Section title="Storage" text="Space used by VEDA in this browser.">
        {est ? <>
          <div class="stat"><span class="stat__value">{fmtBytes(est.usage)}</span><span class="stat__label">used of about {fmtBytes(est.quota)} available · {fileCount} stored file{fileCount === 1 ? '' : 's'}</span></div>
          <div class={'bar' + (est.quota && est.usage / est.quota > 0.8 ? ' bar--over' : '')}><i style={{ width: est.quota ? Math.max(1, (est.usage / est.quota) * 100) + '%' : '0' }} /></div>
          <div class="small">{est.persisted ? <span class="badge-low">✓ Persistent storage is on — the browser won't clear VEDA's data to free space.</span> : <>Persistent storage is off. <Button size="sm" onClick={async () => toast((await requestPersistence()) ? 'Persistent storage turned on' : 'The browser declined. Installing VEDA as an app usually helps.')}>Ask the browser to keep VEDA's data</Button></>}</div>
        </> : <span class="muted small">This browser doesn't report storage usage.</span>}
      </Section>
      <Section title="Export a backup" text={p.lastBackupAt ? `Last full backup: ${fmtDate(p.lastBackupAt.slice(0, 10), { long: true })}.` : 'You have not exported a backup yet.'}>
        <div class="hstack">
          <Button variant="primary" icon="download" disabled={!!busy} onClick={() => doExport()}>{busy === 'export' ? 'Preparing…' : 'Export everything'}</Button>
          <Button disabled={!!busy} onClick={() => doExport(undefined, false, backupFileName().replace('.veda', '-no-files.veda'))}>Export without files</Button>
        </div>
        <p class="xs muted">A .veda file includes all records, settings, photos and study materials. “Without files” is much smaller but leaves out photos and uploaded files.</p>
        <div class="hstack">
          <select class="select" style={{ width: 'auto' }} aria-label="Module to export" id="exp-mod">{MODULES.filter((m) => m.tables.length).map((m) => <option value={m.id}>{moduleName(m.id)}</option>)}</select>
          <Button size="sm" disabled={!!busy} onClick={() => { const id = (document.getElementById('exp-mod') as HTMLSelectElement).value; const m = MODULES.find((x) => x.id === id)!; doExport(m.tables, true, backupFileName().replace('.veda', `-${id}.veda`)); }}>Export one module</Button>
        </div>
        <div class="field" style={{ maxWidth: 320, marginTop: 6 }}><label for="s-remind">Remind me to back up</label>
          <select id="s-remind" class="select" value={p.backupReminderDays} onChange={(e) => setPrefs({ backupReminderDays: Number((e.target as HTMLSelectElement).value) })}>
            <option value={7}>Every week</option><option value={14}>Every 2 weeks</option><option value={30}>Every month</option><option value={0}>Never</option>
          </select></div>
      </Section>
      <Section title="Import a backup" text="Restore from a .veda file. You'll see what it contains and choose how to apply it before anything changes.">
        <label class="btn" style={{ alignSelf: 'flex-start' }}><Icon name="upload" />{busy === 'import' ? 'Reading…' : 'Choose backup file'}
          <input type="file" accept=".veda,.zip,application/zip" class="sr-only" onChange={(e) => { const f = (e.target as HTMLInputElement).files?.[0]; (e.target as HTMLInputElement).value = ''; if (f) onImport(f); }} /></label>
      </Section>
      <Section title="Clear data" text="Permanently delete data on this device. Both actions ask you to confirm by typing.">
        <div class="hstack">
          <select class="select" style={{ width: 'auto' }} aria-label="Module to clear" value={clearMod} onChange={(e) => setClearMod((e.target as HTMLSelectElement).value)}>
            <option value="">Choose a module…</option>{MODULES.filter((m) => m.tables.length).map((m) => <option value={m.id}>{moduleName(m.id)}</option>)}
          </select>
          <Button variant="danger" disabled={!clearMod} onClick={clearModule}>Clear module data</Button>
        </div>
        <div><Button variant="danger" class="btn--solid" onClick={clearAll}>Delete all VEDA data</Button></div>
      </Section>
      {preview && <ImportDialog preview={preview} onClose={() => setPreview(null)} />}
    </>
  );
}

function ImportDialog({ preview, onClose }: { preview: ImportPreview; onClose: () => void }) {
  const [mode, setMode] = useState<'merge' | 'replace'>('merge');
  const [busy, setBusy] = useState(false);
  const m = preview.manifest;
  const counts = Object.entries(m.counts).filter(([, n]) => n > 0);
  const apply = async () => {
    const ok = await confirmDialog(mode === 'replace'
      ? { title: 'Replace your current data?', message: m.scope === 'all' ? 'Everything currently in VEDA on this device will be deleted and replaced by this backup.' : 'The data in the tables included in this backup will be replaced.', confirm: 'Replace', danger: true, typeToConfirm: 'REPLACE' }
      : { title: 'Merge this backup?', message: 'Records from the backup are added. Records that already exist (same ID) are kept as they are, so nothing is overwritten.', confirm: 'Merge' });
    if (!ok) return;
    setBusy(true);
    try { await applyBackup(preview, mode); toast('Backup imported'); onClose(); setTimeout(() => location.reload(), 600); }
    catch (e) { errorToast(e, 'Import failed — nothing was changed'); setBusy(false); }
  };
  return (
    <Modal title="Import backup" onClose={onClose} actions={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={busy} onClick={apply}>{busy ? 'Importing…' : mode === 'merge' ? 'Merge into VEDA' : 'Replace data'}</Button></>}>
      <p class="small muted">Made {fmtDate(m.exportedAt.slice(0, 10), { long: true })} · format v{m.formatVersion} · {m.scope === 'all' ? 'full backup' : 'partial backup (' + (m.scope as string[]).join(', ') + ')'}</p>
      <div class="hstack" style={{ gap: 6, margin: '10px 0' }}>{counts.map(([k, n]) => <span class="chip chip--outline">{k}: {n}</span>)}</div>
      {!!preview.warnings.length && <div class="notice" style={{ marginBottom: 10 }}>{preview.warnings.slice(0, 6).map((w) => <div>{w}</div>)}{preview.warnings.length > 6 && <div>…and {preview.warnings.length - 6} more</div>}</div>}
      <div class="field"><label>How should it be applied?</label>
        <Seg value={mode} onChange={setMode} label="Import mode" options={[{ id: 'merge', label: 'Merge (keep existing)' }, { id: 'replace', label: 'Replace' }]} /></div>
    </Modal>
  );
}

/* ───────── Accessibility ───────── */
function Accessibility() {
  const p = useSignal(prefs);
  return (
    <>
      <Section title="Motion" text="“Reduce” stops the dust drifting and removes animated transitions. The window light stays, perfectly still. VEDA also follows your device's reduced-motion setting.">
        <Seg value={p.motion} onChange={(v) => setPrefs({ motion: v })} label="Motion" options={[{ id: 'system', label: 'Follow device' }, { id: 'reduce', label: 'Reduce motion' }]} />
      </Section>
      <Section title="Text size" text="Scales text across VEDA.">
        <div class="hstack"><input type="range" min={0.9} max={1.3} step={0.05} value={p.textScale} aria-label="Text size" onInput={(e) => setPrefs({ textScale: Number((e.target as HTMLInputElement).value) })} style={{ width: 220, accentColor: 'var(--accent-strong)' }} /><span class="num">{Math.round(p.textScale * 100)}%</span><Button size="sm" variant="quiet" onClick={() => setPrefs({ textScale: 1 })}>Reset</Button></div>
      </Section>
      <Section title="Keyboard" text="Everything in VEDA works with a keyboard.">
        <ul class="small" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.9 }}>
          <li><span class="kbd">⌘/Ctrl K</span> search and commands</li>
          <li><span class="kbd">Tab</span> / <span class="kbd">Shift Tab</span> move between controls; focus is always visible</li>
          <li><span class="kbd">Esc</span> closes dialogs and drawers</li>
          <li><span class="kbd">Enter</span> opens the focused item; <span class="kbd">Alt ←/→</span> reorders vision board cards</li>
        </ul>
      </Section>
    </>
  );
}

function Privacy() {
  return (
    <>
      <Section title="Local-first by design" text="VEDA has no server, no account and no tracking.">
        <ul class="small" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.9 }}>
          <li>Records, photos and files are stored in this browser (IndexedDB). Small settings use localStorage.</li>
          <li>The website itself is just public code hosted on GitHub Pages. None of your information is ever sent there.</li>
          <li>Data is specific to this browser on this device. Another browser or device starts empty.</li>
          <li>Clearing your browser's site data, or using a private window, can erase VEDA's data. Export backups regularly.</li>
          <li>Installing VEDA as an app (Add to Dock / Home Screen / Install) makes browsers — especially Safari — keep its data more reliably.</li>
          <li>Backups contain all of your private data. Never upload them to a public place such as a GitHub repository.</li>
        </ul>
      </Section>
      <Section title="About" text="VEDA — Command Center, version 1.0.">
        <p class="small muted">Fonts (Fraunces and Inter) are bundled with the app, so VEDA makes no requests to font or analytics services.</p>
      </Section>
    </>
  );
}
