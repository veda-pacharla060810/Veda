import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { signal, useSignal } from '../lib/signal';
import { route } from '../lib/router';
import { MODULES } from '../app/registry';
import { Icon } from './Icon';

/* ───────── Button ───────── */
type BtnProps = Record<string, any> & {
  variant?: 'primary' | 'quiet' | 'danger' | 'default'; size?: 'sm' | 'lg'; icon?: string; iconOnly?: boolean; label?: string; disabled?: boolean; type?: string;
};
export function Button({ variant = 'default', size, icon, iconOnly, label, children, class: cls, ...rest }: BtnProps) {
  const c = ['btn', variant !== 'default' && `btn--${variant}`, size && `btn--${size}`, iconOnly && 'btn--icon', cls].filter(Boolean).join(' ');
  return (
    <button type="button" class={c} aria-label={iconOnly ? label : undefined} title={iconOnly ? label : undefined} {...(rest as any)}>
      {icon && <Icon name={icon} />}
      {!iconOnly && (children ?? label)}
    </button>
  );
}

/* ───────── Card ───────── */
export function Card({ title, eyebrow, variant = 'paper', actions, children, class: cls, foot, ...rest }: { title?: ComponentChildren; eyebrow?: string; variant?: 'paper' | 'veil' | 'plain'; actions?: ComponentChildren; children?: ComponentChildren; class?: string; foot?: ComponentChildren } & Record<string, any>) {
  return (
    <section class={`card ${variant === 'paper' ? 'lit' : 'card--' + variant} ` + (cls || '')} {...(rest as any)}>
      {(title || actions || eyebrow) && (
        <div class="card__head">
          {typeof title === 'string' || eyebrow ? <div>{eyebrow && <span class="eyebrow eyebrow--plain card__eyebrow">{eyebrow}</span>}{typeof title === 'string' ? <h3 class="card__title">{title}</h3> : title}</div> : title || <span />}
          {actions && <div class="hstack">{actions}</div>}
        </div>
      )}
      {children}
      {foot && <div class="card__foot">{foot}</div>}
    </section>
  );
}

const GROUP_EYEBROW: Record<string, string> = { Home: 'Home', Plan: 'Plan', Grow: 'Grow', Record: 'Record', Manage: 'Manage', Know: 'Know', Insights: 'Insights' };
export function PageHead({ title, sub, children, eyebrow }: { title: string; sub?: ComponentChildren; children?: ComponentChildren; eyebrow?: string }) {
  useEffect(() => { document.title = `${title} · VEDA`; }, [title]);
  const r = useSignal(route);
  const mod = MODULES.find((m) => m.id === r.parts[0]);
  const idx = mod ? MODULES.indexOf(mod) + 1 : 0;
  const eb = eyebrow ?? (mod ? `${GROUP_EYEBROW[mod.group]} · No. ${String(idx).padStart(2, '0')}` : r.parts[0] === 'settings' ? 'Your preferences' : '');
  // the last word of a title is set in italic, like a magazine headline
  const words = title.split(' ');
  const head = words.length > 1 ? <>{words.slice(0, -1).join(' ')} <em>{words[words.length - 1]}</em></> : <em>{title}</em>;
  return (
    <header class="page__head">
      <div>
        {eb && <div class="eyebrow page__eyebrow">{eb}</div>}
        <h1 class="page__title">{head}</h1>
        {sub && <div class="page__sub">{sub}</div>}
      </div>
      {children && <div class="hstack">{children}</div>}
    </header>
  );
}

export function Empty({ icon = 'sun', title, text, action, small }: { icon?: string; title: string; text?: ComponentChildren; action?: ComponentChildren; small?: boolean }) {
  return (
    <div class={'empty' + (small ? ' empty--sm' : '')}>
      <div class="empty__mark"><Icon name={icon} /></div>
      <div class="empty__title">{title}</div>
      {text && <p class="empty__text">{text}</p>}
      {action && <div style={{ marginTop: 8 }}>{action}</div>}
    </div>
  );
}

/* ───────── Tabs / segmented ───────── */
export function Tabs<T extends string>({ tabs, value, onChange, label }: { tabs: { id: T; label: string }[]; value: T; onChange: (v: T) => void; label?: string }) {
  return (
    <div class="tabs" role="tablist" aria-label={label}>
      {tabs.map((t) => (
        <button role="tab" class="tab" aria-selected={value === t.id} onClick={() => onChange(t.id)}>{t.label}</button>
      ))}
    </div>
  );
}
export function Seg<T extends string>({ options, value, onChange, label }: { options: { id: T; label: ComponentChildren; title?: string }[]; value: T; onChange: (v: T) => void; label?: string }) {
  return (
    <div class="seg" role="group" aria-label={label}>
      {options.map((o) => <button aria-pressed={value === o.id} title={o.title} onClick={() => onChange(o.id)}>{o.label}</button>)}
    </div>
  );
}

/* ───────── Overlay (modal / drawer) with focus trap + Esc ───────── */
function useOverlay(onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const el = ref.current;
    const first = el?.querySelector<HTMLElement>('[autofocus], input:not([type=hidden]), select, textarea, button');
    setTimeout(() => first?.focus(), 30);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); onClose(); }
      if (e.key === 'Tab' && el) {
        const f = [...el.querySelectorAll<HTMLElement>('a[href],button:not([disabled]),input:not([disabled]),select,textarea,[tabindex]:not([tabindex="-1"])')].filter((x) => x.offsetParent !== null);
        if (!f.length) return;
        if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
      }
    };
    el?.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => { el?.removeEventListener('keydown', onKey); document.body.style.overflow = ''; prev?.focus?.(); };
  }, []);
  return ref;
}

export function Modal({ title, onClose, children, actions, wide }: { title: string; onClose: () => void; children?: ComponentChildren; actions?: ComponentChildren; wide?: boolean }) {
  const ref = useOverlay(onClose);
  return (
    <div class="overlay" ref={ref} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div class={'modal' + (wide ? ' modal--wide' : '')} role="dialog" aria-modal="true" aria-label={title}>
        <div class="spread" style={{ marginBottom: 6 }}>
          <h2>{title}</h2>
          <Button variant="quiet" iconOnly icon="x" label="Close" onClick={onClose} />
        </div>
        {children}
        {actions && <div class="modal__actions">{actions}</div>}
      </div>
    </div>
  );
}

export function Drawer({ title, onClose, children, foot, wide, headActions }: { title: string; onClose: () => void; children?: ComponentChildren; foot?: ComponentChildren; wide?: boolean; headActions?: ComponentChildren }) {
  const ref = useOverlay(onClose);
  return (
    <div class="overlay" ref={ref} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div class={'drawer' + (wide ? ' drawer--wide' : '')} role="dialog" aria-modal="true" aria-label={title}>
        <div class="drawer__head">
          <h2 class="ellipsis">{title}</h2>
          <div class="hstack">{headActions}<Button variant="quiet" iconOnly icon="x" label="Close" onClick={onClose} /></div>
        </div>
        <div class="drawer__body">{children}</div>
        {foot && <div class="drawer__foot">{foot}</div>}
      </div>
    </div>
  );
}

/* ───────── Toasts ───────── */
type Toast = { id: number; text: string; kind?: 'error'; action?: { label: string; run: () => void } };
const toasts = signal<Toast[]>([]);
let tid = 0;
export function toast(text: string, opts: { kind?: 'error'; action?: Toast['action']; ms?: number } = {}) {
  const t = { id: ++tid, text, kind: opts.kind, action: opts.action };
  toasts.value = [...toasts.value, t];
  setTimeout(() => (toasts.value = toasts.value.filter((x) => x.id !== t.id)), opts.ms ?? (opts.kind === 'error' ? 7000 : 3600));
}
export function errorToast(e: any, prefix = 'Something went wrong') {
  console.error(e);
  toast(`${prefix}: ${e?.message || e}`, { kind: 'error' });
}
export function Toasts() {
  const list = useSignal(toasts);
  return (
    <div class="toasts" role="status" aria-live="polite">
      {list.map((t) => (
        <div class={'toast' + (t.kind ? ' toast--' + t.kind : '')}>
          <span>{t.text}</span>
          {t.action && <button onClick={() => { t.action!.run(); toasts.value = toasts.value.filter((x) => x.id !== t.id); }}>{t.action.label}</button>}
        </div>
      ))}
    </div>
  );
}

/* ───────── Confirm dialog (promise-based) ───────── */
interface ConfirmOpts { title: string; message?: ComponentChildren; confirm?: string; danger?: boolean; typeToConfirm?: string; cancel?: string }
const confirmState = signal<(ConfirmOpts & { resolve: (v: boolean) => void }) | null>(null);
export function confirmDialog(o: ConfirmOpts): Promise<boolean> {
  return new Promise((resolve) => (confirmState.value = { ...o, resolve }));
}
export function ConfirmHost() {
  const s = useSignal(confirmState);
  const [typed, setTyped] = useState('');
  if (!s) return null;
  const close = (v: boolean) => { s.resolve(v); confirmState.value = null; setTyped(''); };
  const blocked = !!s.typeToConfirm && typed.trim() !== s.typeToConfirm;
  return (
    <Modal title={s.title} onClose={() => close(false)} actions={<>
      <Button onClick={() => close(false)}>{s.cancel || 'Cancel'}</Button>
      <Button variant={s.danger ? 'danger' : 'primary'} class={s.danger ? 'btn--solid' : ''} disabled={blocked} onClick={() => close(true)}>{s.confirm || 'Confirm'}</Button>
    </>}>
      {s.message && <div class="muted" style={{ fontSize: 'var(--fs-md)' }}>{s.message}</div>}
      {s.typeToConfirm && (
        <div class="field" style={{ marginTop: 14 }}>
          <label for="confirm-type">Type <b>{s.typeToConfirm}</b> to confirm</label>
          <input id="confirm-type" class="input" value={typed} onInput={(e) => setTyped((e.target as HTMLInputElement).value)} autoFocus />
        </div>
      )}
    </Modal>
  );
}

/* ───────── Dropdown menu ───────── */
export function Menu({ items, label = 'More actions', icon = 'more' }: { items: ({ label: string; icon?: string; run: () => void; danger?: boolean } | false | null | undefined)[]; label?: string; icon?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', off);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', off); document.removeEventListener('keydown', esc); };
  }, [open]);
  return (
    <div ref={ref} style={{ position: 'relative' }} onClick={(e) => e.stopPropagation()}>
      <Button variant="quiet" size="sm" iconOnly icon={icon} label={label} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)} />
      {open && (
        <div class="menu" role="menu" style={{ right: 0, top: 36 }}>
          {items.filter(Boolean).map((it: any) => (
            <button role="menuitem" class={it.danger ? 'danger' : ''} onClick={() => { setOpen(false); it.run(); }}>
              {it.icon && <Icon name={it.icon} />}{it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function ProgressBar({ value, max = 100, over }: { value: number; max?: number; over?: boolean }) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  return <div class={'bar' + (over ? ' bar--over' : '')} role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}><i style={{ width: pct + '%' }} /></div>;
}

export function SearchInput({ value, onInput, placeholder = 'Search…', label }: { value: string; onInput: (v: string) => void; placeholder?: string; label?: string }) {
  return <input type="search" class="input input--search" value={value} placeholder={placeholder} aria-label={label || placeholder} onInput={(e) => onInput((e.target as HTMLInputElement).value)} />;
}

export function Dot({ color }: { color?: string }) {
  return <span class="dot" style={{ background: color || 'var(--accent)' }} />;
}
