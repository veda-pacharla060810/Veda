import { useEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { getFile, kindOf, downloadBlob, type FileRow, type FileKind } from '../data/files';
import { useLive, useObjectUrl } from '../lib/hooks';
import { renderMarkdown } from '../lib/markdown';
import { Button } from './ui';
import { Icon } from './Icon';

export function useFile(id?: string | null) {
  return useLive(() => getFile(id), [id]);
}

export function FileThumb({ id, size = 64, rounded = 10, alt = '' }: { id?: string | null; size?: number; rounded?: number; alt?: string }) {
  const f = useFile(id);
  const url = useObjectUrl(f && f.mime.startsWith('image/') ? f.blob : null);
  const style = { width: size, height: size, borderRadius: rounded, objectFit: 'cover' as const, background: 'var(--surface-sunk)', border: '1px solid var(--line)', flex: 'none' };
  if (url) return <img src={url} alt={alt} style={style} loading="lazy" />;
  return <div style={{ ...style, display: 'grid', placeItems: 'center', color: 'var(--ink-muted)' }}><Icon name="image" /></div>;
}

export function FileImage({ id, alt = '', style, class: cls }: { id?: string | null; alt?: string; style?: any; class?: string }) {
  const f = useFile(id);
  const url = useObjectUrl(f?.blob);
  if (!url) return <div class={cls} style={{ ...style, background: 'var(--surface-sunk)' }} />;
  return <img src={url} alt={alt} style={style} class={cls} loading="lazy" />;
}

const KIND_STYLE: Record<FileKind, { label: string; color: string }> = {
  pdf: { label: 'PDF', color: '#B3495A' }, slides: { label: 'SLIDES', color: '#C27A3C' }, doc: { label: 'DOC', color: '#3F6FA8' },
  sheet: { label: 'SHEET', color: '#3E8A5C' }, image: { label: 'IMG', color: '#8A6BB3' }, text: { label: 'TEXT', color: '#6B6B6B' }, other: { label: 'FILE', color: '#7A6A60' },
};
export function KindBadge({ kind, name }: { kind: FileKind; name?: string }) {
  const ext = name?.split('.').pop()?.toUpperCase();
  const s = KIND_STYLE[kind];
  return <span class="chip" style={{ background: s.color, color: '#fff', letterSpacing: '.05em', fontSize: 10 }}>{ext && ext.length <= 4 ? ext : s.label}</span>;
}

/* ───────── Previews ───────── */
export function FilePreview({ fileId, height = '62vh' }: { fileId: string; height?: string }) {
  const f = useFile(fileId);
  if (f === undefined) return <div class="muted small">Loading…</div>;
  if (!f) return <div class="notice">This file is missing from storage.</div>;
  return <PreviewBody f={f} height={height} />;
}

function PreviewBody({ f, height }: { f: FileRow; height: string }) {
  const kind = kindOf(f.name, f.mime);
  const ext = f.name.split('.').pop()?.toLowerCase();
  const url = useObjectUrl(f.blob);
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const box = { width: '100%', height, border: '1px solid var(--line)', borderRadius: 12, background: 'var(--surface-sunk)' };
  if (kind === 'pdf') {
    if (isIOS) return <Fallback f={f} note="PDF previews open in a new tab on iPhone and iPad." openUrl={url} />;
    return url ? <iframe title={f.name} src={url} style={box} /> : null;
  }
  if (kind === 'image') return url ? <img src={url} alt={f.name} style={{ maxWidth: '100%', maxHeight: height, margin: '0 auto', borderRadius: 12 }} /> : null;
  if (kind === 'text') return <TextPreview f={f} height={height} />;
  if (ext === 'csv') return <CsvPreview f={f} height={height} />;
  if (ext === 'docx') return <DocxPreview f={f} height={height} />;
  if (ext === 'xlsx') return <XlsxPreview f={f} height={height} />;
  return <Fallback f={f} note={kind === 'slides' ? 'Browsers cannot display presentation files directly. Download it to open in PowerPoint, Keynote or Google Slides.' : 'This file type cannot be previewed in the browser. Download it to open it.'} />;
}

function Fallback({ f, note, openUrl }: { f: FileRow; note: string; openUrl?: string }) {
  return (
    <div class="empty card--sunk" style={{ borderRadius: 12 }}>
      <div class="empty__mark"><Icon name="file" /></div>
      <div class="empty__title">{f.name}</div>
      <p class="empty__text">{note}</p>
      <div class="hstack" style={{ justifyContent: 'center' }}>
        {openUrl && <a class="btn btn--primary" href={openUrl} target="_blank" rel="noopener">Open</a>}
        <Button icon="download" onClick={() => downloadBlob(f.blob, f.name)}>Download</Button>
      </div>
    </div>
  );
}

function TextPreview({ f, height }: { f: FileRow; height: string }) {
  const [text, setText] = useState('');
  useEffect(() => { f.blob.text().then((t) => setText(t.slice(0, 400000))); }, [f]);
  const md = /\.(md|markdown)$/i.test(f.name);
  return md ? <div class="md card card--sunk" style={{ maxHeight: height, overflow: 'auto' }} dangerouslySetInnerHTML={{ __html: renderMarkdown(text) }} />
    : <pre class="card card--sunk" style={{ maxHeight: height, overflow: 'auto', whiteSpace: 'pre-wrap', fontSize: 13 }}>{text}</pre>;
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

function GridTable({ rows, height }: { rows: string[][]; height: string }) {
  const shown = rows.slice(0, 500);
  return (
    <div class="table-wrap" style={{ maxHeight: height, overflow: 'auto' }}>
      <table class="tbl">
        <tbody>{shown.map((r, i) => <tr>{r.slice(0, 60).map((c) => (i === 0 ? <th>{c}</th> : <td>{c}</td>))}</tr>)}</tbody>
      </table>
      {rows.length > 500 && <div class="small muted" style={{ padding: 10 }}>Showing the first 500 of {rows.length} rows.</div>}
    </div>
  );
}

function CsvPreview({ f, height }: { f: FileRow; height: string }) {
  const [rows, setRows] = useState<string[][] | null>(null);
  useEffect(() => { f.blob.text().then((t) => setRows(parseCsv(t))); }, [f]);
  return rows ? <GridTable rows={rows} height={height} /> : <div class="muted small">Loading…</div>;
}

function DocxPreview({ f, height }: { f: FileRow; height: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [err, setErr] = useState(false);
  useEffect(() => {
    let alive = true;
    import('docx-preview')
      .then((m) => alive && ref.current && m.renderAsync(f.blob, ref.current, undefined, { inWrapper: false, ignoreWidth: true, breakPages: false }))
      .catch(() => setErr(true));
    return () => { alive = false; };
  }, [f]);
  if (err) return <Fallback f={f} note="This document could not be previewed. Download it to open it." />;
  return <div ref={ref} class="card" style={{ maxHeight: height, overflow: 'auto', background: '#fff', color: '#222' }} />;
}

/* Minimal read-only XLSX reader: unzips the workbook and reads cell values. */
function XlsxPreview({ f, height }: { f: FileRow; height: string }) {
  const [sheets, setSheets] = useState<{ name: string; rows: string[][] }[] | null>(null);
  const [active, setActive] = useState(0);
  const [err, setErr] = useState(false);
  useEffect(() => { readXlsx(f.blob).then(setSheets).catch(() => setErr(true)); }, [f]);
  if (err) return <Fallback f={f} note="This spreadsheet could not be previewed. Download it to open it." />;
  if (!sheets) return <div class="muted small">Reading spreadsheet…</div>;
  return (
    <div class="stack-sm">
      {sheets.length > 1 && <div class="hstack" style={{ gap: 4 }}>{sheets.map((s, i) => <button class="chip chip--btn" aria-pressed={i === active} onClick={() => setActive(i)}>{s.name}</button>)}</div>}
      {sheets[active] ? <GridTable rows={sheets[active].rows} height={height} /> : <div class="muted">Empty workbook.</div>}
    </div>
  );
}

export async function readXlsx(blob: Blob): Promise<{ name: string; rows: string[][] }[]> {
  const { unzipSync, strFromU8 } = await import('fflate');
  const files = unzipSync(new Uint8Array(await blob.arrayBuffer()));
  const xml = (p: string) => (files[p] ? new DOMParser().parseFromString(strFromU8(files[p]), 'application/xml') : null);
  const shared: string[] = [];
  const ss = xml('xl/sharedStrings.xml');
  ss?.querySelectorAll('si').forEach((si) => shared.push([...si.querySelectorAll('t')].map((t) => t.textContent || '').join('')));
  const wb = xml('xl/workbook.xml');
  const rels = xml('xl/_rels/workbook.xml.rels');
  const relMap: Record<string, string> = {};
  rels?.querySelectorAll('Relationship').forEach((r) => (relMap[r.getAttribute('Id') || ''] = r.getAttribute('Target') || ''));
  const out: { name: string; rows: string[][] }[] = [];
  const sheetEls = wb ? [...wb.getElementsByTagName('sheet')] : [];
  for (const s of sheetEls.slice(0, 20)) {
    const rid = s.getAttribute('r:id') || s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') || '';
    let target = relMap[rid] || '';
    target = target.startsWith('/') ? target.slice(1) : 'xl/' + target.replace(/^\.\//, '');
    const doc = xml(target);
    if (!doc) continue;
    const rows: string[][] = [];
    for (const r of [...doc.getElementsByTagName('row')].slice(0, 2000)) {
      const row: string[] = [];
      for (const c of [...r.getElementsByTagName('c')]) {
        const ref = c.getAttribute('r') || '';
        const col = colIndex(ref.replace(/\d+/g, ''));
        const t = c.getAttribute('t');
        const v = c.getElementsByTagName('v')[0]?.textContent ?? '';
        let val = v;
        if (t === 's') val = shared[Number(v)] ?? '';
        else if (t === 'inlineStr') val = [...c.getElementsByTagName('t')].map((x) => x.textContent).join('');
        else if (t === 'b') val = v === '1' ? 'TRUE' : 'FALSE';
        while (row.length < col) row.push('');
        row[col] = val;
      }
      rows.push(row);
    }
    out.push({ name: s.getAttribute('name') || `Sheet ${out.length + 1}`, rows });
  }
  return out;
}
function colIndex(letters: string) {
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return Math.max(0, n - 1);
}

/* ───────── Drop zone ───────── */
export function DropZone({ onFiles, children, accept, multiple = true, label = 'Drop files here or choose files' }: { onFiles: (files: File[]) => void; children?: ComponentChildren; accept?: string; multiple?: boolean; label?: string }) {
  const [over, setOver] = useState(false);
  return (
    <div
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={(e) => { if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)) setOver(false); }}
      onDrop={(e) => { e.preventDefault(); setOver(false); const fs = [...(e.dataTransfer?.files || [])]; if (fs.length) onFiles(fs); }}
      style={{ outline: over ? '2px dashed var(--accent-strong)' : 'none', outlineOffset: 4, borderRadius: 16, transition: 'outline .1s' }}
    >
      {children || (
        <label class="empty card card--sunk" style={{ cursor: 'pointer', borderStyle: 'dashed' }}>
          <div class="empty__mark"><Icon name="upload" /></div>
          <div class="empty__title">{label}</div>
          <input type="file" class="sr-only" accept={accept} multiple={multiple} onChange={(e) => { const fs = [...((e.target as HTMLInputElement).files || [])]; if (fs.length) onFiles(fs); (e.target as HTMLInputElement).value = ''; }} />
        </label>
      )}
    </div>
  );
}
