/** Hand-built SVG charts that use the design tokens (no chart library). */

export function BarChart({ data, height = 180, format = (n: number) => String(Math.round(n * 10) / 10), label }: {
  data: { label: string; value: number; highlight?: boolean }[]; height?: number; format?: (n: number) => string; label: string;
}) {
  const max = Math.max(1, ...data.map((d) => d.value));
  const w = 100 / Math.max(1, data.length);
  return (
    <figure style={{ margin: 0 }} role="img" aria-label={label + ': ' + data.map((d) => `${d.label} ${format(d.value)}`).join(', ')}>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6, height, padding: '18px 0 0', borderBottom: '1px solid var(--line)' }}>
        {data.map((d) => {
          const h = (d.value / max) * (height - 26);
          return (
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-end', height: '100%', minWidth: 0 }} title={`${d.label}: ${format(d.value)}`}>
              <span class="xs muted num" style={{ marginBottom: 4, whiteSpace: 'nowrap' }}>{d.value ? format(d.value) : ''}</span>
              <div style={{ width: `min(42px, 80%)`, height: Math.max(d.value ? 2 : 0, h), borderRadius: '6px 6px 2px 2px', background: d.highlight ? 'var(--accent-strong)' : 'color-mix(in srgb, var(--accent) 80%, var(--surface))', transition: 'height .3s var(--ease)' }} />
            </div>
          );
        })}
      </div>
      <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
        {data.map((d) => <span class="xs muted" style={{ flex: 1, textAlign: 'center', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', width: w + '%' }}>{d.label}</span>)}
      </div>
    </figure>
  );
}

export function HBars({ data, format = (n: number) => String(n), max: maxIn }: { data: { label: string; value: number; color?: string; sub?: string }[]; format?: (n: number) => string; max?: number }) {
  const max = maxIn ?? Math.max(1, ...data.map((d) => d.value));
  return (
    <div class="stack-sm">
      {data.map((d) => (
        <div>
          <div class="spread small" style={{ marginBottom: 4 }}>
            <span class="hstack" style={{ gap: 8 }}><span class="dot" style={{ background: d.color || 'var(--accent-strong)' }} />{d.label}</span>
            <span class="num">{format(d.value)}{d.sub && <span class="muted"> · {d.sub}</span>}</span>
          </div>
          <div class="bar"><i style={{ width: `${Math.min(100, (d.value / max) * 100)}%`, background: d.color || 'var(--accent-strong)' }} /></div>
        </div>
      ))}
    </div>
  );
}

export function LineChart({ points, height = 160, format = (n: number) => String(n), label, yMin }: {
  points: { label: string; value: number | null }[]; height?: number; format?: (n: number) => string; label: string; yMin?: number;
}) {
  const vals = points.map((p) => p.value).filter((v): v is number => v != null);
  if (!vals.length) return null;
  const W = 600, H = height, P = 24;
  const lo = yMin ?? Math.min(...vals), hi = Math.max(...vals);
  const span = hi - lo || 1;
  const x = (i: number) => P + (i * (W - 2 * P)) / Math.max(1, points.length - 1);
  const y = (v: number) => H - P - ((v - lo) / span) * (H - 2 * P);
  let d = '';
  points.forEach((p, i) => { if (p.value == null) return; d += (d ? ' L' : 'M') + x(i).toFixed(1) + ' ' + y(p.value).toFixed(1); });
  return (
    <figure style={{ margin: 0 }} role="img" aria-label={label}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} preserveAspectRatio="none" style={{ overflow: 'visible' }}>
        <line x1={P} x2={W - P} y1={H - P} y2={H - P} stroke="var(--line)" />
        <path d={d} fill="none" stroke="var(--accent-strong)" stroke-width="2.2" vector-effect="non-scaling-stroke" stroke-linejoin="round" />
        {points.map((p, i) => p.value != null && <circle cx={x(i)} cy={y(p.value)} r="3.5" fill="var(--surface)" stroke="var(--accent-strong)" stroke-width="2" vector-effect="non-scaling-stroke"><title>{`${p.label}: ${format(p.value)}`}</title></circle>)}
      </svg>
      <div class="spread xs muted" style={{ marginTop: 2 }}><span>{points[0]?.label}</span><span>{points[points.length - 1]?.label}</span></div>
    </figure>
  );
}
