import { useState } from 'preact/hooks';
import { prefs, setPrefs, markOnboarded } from '../data/prefs';
import { useSignal } from '../lib/signal';
import { THEMES } from './themes';
import { MODULES, moduleState, setModuleState } from './registry';
import { WIDGETS, saveLayout, DEFAULT_LAYOUT } from '../modules/dashboard/meta';
import { CURRENCIES } from '../domain/money';
import { Button } from '../components/ui';
import { Icon } from '../components/Icon';
import { requestPersistence } from './storage';

const STEPS = ['Welcome', 'Theme', 'Modules', 'Region', 'Dashboard', 'Ready'];

export function Onboarding({ onDone }: { onDone: () => void }) {
  const p = useSignal(prefs);
  const ms = useSignal(moduleState);
  const [step, setStep] = useState(0);
  const [widgets, setWidgets] = useState<Set<string>>(new Set(['welcome', 'photos', 'quick', 'deadlines']));

  const finish = async () => {
    const layout = DEFAULT_LAYOUT.map((l) => ({ ...l, hidden: !widgets.has(l.id) }));
    await saveLayout(layout);
    await setModuleState({ enabled: { ...ms.enabled, dashboard: true } });
    requestPersistence();
    markOnboarded();
    onDone();
  };
  const toggleMod = (id: string) => setModuleState({ enabled: { ...ms.enabled, [id]: !ms.enabled[id] } });

  return (
    <div class="onb">
      <div class="onb__card card lit">
        <div class="onb__progress" aria-label={`Step ${step + 1} of ${STEPS.length}`}>
          {STEPS.map((s, i) => <span class={i <= step ? 'on' : ''} title={s} />)}
        </div>

        {step === 0 && (
          <div class="stack">
            <div class="onb__brand"><span>VEDA</span><small>COMMAND CENTER</small></div>
            <h1 class="onb__title">A quiet place for every part of your life.</h1>
            <p class="muted">VEDA is yours to shape. Turn on only the parts you want, enter your own schedule, and change any of these choices later in Settings.</p>
            <div class="field">
              <label for="onb-name">What should VEDA call you? <span class="muted">(optional)</span></label>
              <input id="onb-name" class="input" value={p.name} placeholder="Your name" onInput={(e) => setPrefs({ name: (e.target as HTMLInputElement).value })} />
            </div>
            <div class="notice notice--info">
              <b>Private by design.</b> Everything you add stays in this browser on this device. There is no account, no cloud and no sync. Export a backup from Settings now and then — clearing browser data or switching browsers won't bring your data along.
            </div>
          </div>
        )}

        {step === 1 && (
          <div class="stack">
            <h2>Choose a look</h2>
            <p class="muted">The sunlight and floating dust stay with every theme. You can also pick your own colours later.</p>
            <div class="grid-auto" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))' }}>
              {THEMES.map((t) => (
                <button class="theme-swatch" aria-pressed={p.theme === t.id} onClick={() => setPrefs({ theme: t.id, appearance: t.dark ? 'dark' : 'light' })}>
                  <span class="theme-swatch__art" style={{ background: `linear-gradient(135deg, ${t.sun} 0%, ${t.bg} 45%, ${t.bg2} 100%)` }}>
                    <i style={{ background: t.surface }} /><b style={{ background: t.accentStrong }} />
                  </span>
                  <span class="theme-swatch__name">{t.name}{t.id === 'pink-neo' && <span class="muted xs"> · default</span>}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {step === 2 && (
          <div class="stack">
            <h2>What would you like to use?</h2>
            <p class="muted">Pick as few or as many as you like. Turning a module off later never deletes its data.</p>
            <div class="onb__mods">
              {MODULES.filter((m) => !m.alwaysOn).map((m) => (
                <label class={'onb__mod' + (ms.enabled[m.id] ? ' on' : '')}>
                  <input type="checkbox" checked={!!ms.enabled[m.id]} onChange={() => toggleMod(m.id)} />
                  <Icon name={m.icon} />
                  <span><b>{m.name}</b><small>{m.description}</small></span>
                </label>
              ))}
            </div>
          </div>
        )}

        {step === 3 && (
          <div class="stack">
            <h2>Regional preferences</h2>
            <div class="form-grid">
              <div class="field"><label for="onb-df">Date format</label>
                <select id="onb-df" class="select" value={p.dateFormat} onChange={(e) => setPrefs({ dateFormat: (e.target as HTMLSelectElement).value as any })}>
                  <option value="DMY">31/12/2027</option><option value="MDY">12/31/2027</option><option value="YMD">2027-12-31</option>
                </select></div>
              <div class="field"><label for="onb-tf">Time format</label>
                <select id="onb-tf" class="select" value={p.timeFormat} onChange={(e) => setPrefs({ timeFormat: (e.target as HTMLSelectElement).value as any })}>
                  <option value="12">12-hour (2:30 PM)</option><option value="24">24-hour (14:30)</option>
                </select></div>
              <div class="field"><label for="onb-ws">Week starts on</label>
                <select id="onb-ws" class="select" value={p.weekStart} onChange={(e) => setPrefs({ weekStart: Number((e.target as HTMLSelectElement).value) as any })}>
                  <option value={1}>Monday</option><option value={0}>Sunday</option><option value={6}>Saturday</option>
                </select></div>
              <div class="field"><label for="onb-cur">Currency <span class="muted">(for Finance)</span></label>
                <select id="onb-cur" class="select" value={p.currency} onChange={(e) => setPrefs({ currency: (e.target as HTMLSelectElement).value })}>
                  <option value="">Not set</option>
                  {CURRENCIES.map((c) => <option value={c.code}>{c.code}</option>)}
                </select></div>
            </div>
          </div>
        )}

        {step === 4 && (
          <div class="stack">
            <h2>Your dashboard</h2>
            <p class="muted">Choose what appears first. You can add, remove, resize and reorder widgets any time with “Edit layout”.</p>
            <div class="onb__mods">
              {WIDGETS.filter((w) => !w.mod || ms.enabled[w.mod]).map((w) => (
                <label class={'onb__mod' + (widgets.has(w.id) ? ' on' : '')}>
                  <input type="checkbox" checked={widgets.has(w.id)} onChange={() => { const s = new Set(widgets); s.has(w.id) ? s.delete(w.id) : s.add(w.id); setWidgets(s); }} />
                  <span><b>{w.title}</b><small>{w.description}</small></span>
                </label>
              ))}
            </div>
          </div>
        )}

        {step === 5 && (
          <div class="stack">
            <h2>Everything is ready{p.name ? `, ${p.name}` : ''}.</h2>
            <p class="muted">A few things worth knowing:</p>
            <ul class="muted" style={{ paddingLeft: 18, margin: 0, lineHeight: 1.8 }}>
              <li>Press <span class="kbd">⌘ K</span> or <span class="kbd">Ctrl K</span> to search everything or jump anywhere.</li>
              <li>Install VEDA as an app (Safari: Share → Add to Dock / Home Screen; Chrome/Edge: the install icon in the address bar). Installed apps keep their data more reliably, especially in Safari.</li>
              <li>Back up regularly from Settings → Data. A backup is one file containing everything, including photos and study materials.</li>
            </ul>
          </div>
        )}

        <div class="onb__nav">
          {step > 0 ? <Button onClick={() => setStep(step - 1)}>Back</Button> : <span />}
          <div class="hstack">
            {step > 0 && step < 5 && <Button variant="quiet" onClick={() => setStep(step + 1)}>Skip</Button>}
            {step < 5 ? <Button variant="primary" onClick={() => setStep(step + 1)}>{step === 0 ? 'Begin' : 'Continue'}</Button>
              : <Button variant="primary" size="lg" onClick={finish}>Enter VEDA</Button>}
          </div>
        </div>
      </div>
    </div>
  );
}
