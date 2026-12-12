import { Zip, ZipPassThrough, ZipDeflate, unzip, strToU8, strFromU8 } from 'fflate';
import { db, table, TABLE_NAMES, type TableName, type Row } from './db';
import { prefs, setPrefs, DEFAULT_PREFS } from './prefs';
import type { FileRow } from './files';

/**
 * .veda backup = ZIP archive:
 *   manifest.json        format, version, counts, file sizes
 *   prefs.json           lightweight settings
 *   data/<table>.json    records (file rows without bytes)
 *   files/<fileId>       raw bytes
 */
export const BACKUP_FORMAT = 'veda-backup';
export const BACKUP_VERSION = 1;
export const SCHEMA_VERSION = 1;

export interface Manifest {
  format: string;
  formatVersion: number;
  schemaVersion: number;
  appVersion: string;
  exportedAt: string;
  scope: 'all' | string[];
  counts: Record<string, number>;
  files: Record<string, { size: number; name: string; mime: string; sha256: string }>;
}

export async function exportBackup(onlyTables?: TableName[], includeFiles = true): Promise<Blob> {
  const names = onlyTables ? [...new Set([...onlyTables, 'categories', 'links'] as TableName[])] : TABLE_NAMES;
  const parts: BlobPart[] = [];
  let err: any = null;
  const zip = new Zip((e, chunk) => {
    if (e) err = e;
    else parts.push(chunk as unknown as BlobPart);
  });
  const addText = (path: string, text: string) => {
    const f = new ZipDeflate(path, { level: 6 });
    zip.add(f);
    f.push(strToU8(text), true);
  };

  const manifest: Manifest = {
    format: BACKUP_FORMAT, formatVersion: BACKUP_VERSION, schemaVersion: SCHEMA_VERSION, appVersion: '1.0.0',
    exportedAt: new Date().toISOString(), scope: onlyTables ? onlyTables : 'all', counts: {}, files: {},
  };

  const fileIds = new Set<string>();
  for (const n of names) {
    if (n === 'files') continue;
    const rows = await table(n).toArray();
    manifest.counts[n] = rows.length;
    if (onlyTables) collectFileIds(rows, fileIds);
    addText(`data/${n}.json`, JSON.stringify(rows));
  }

  const fileRows: FileRow[] = onlyTables
    ? ((await table('files').bulkGet([...fileIds])).filter(Boolean) as FileRow[])
    : ((await table('files').toArray()) as FileRow[]);
  const meta = fileRows.map(({ blob, ...m }) => m);
  manifest.counts.files = fileRows.length;
  addText('data/files.json', JSON.stringify(meta));
  if (includeFiles) {
    for (const f of fileRows) {
      manifest.files[f.id] = { size: f.size, name: f.name, mime: f.mime, sha256: f.sha256 };
      const entry = new ZipPassThrough(`files/${f.id}`);
      zip.add(entry);
      entry.push(new Uint8Array(await f.blob.arrayBuffer()), true);
    }
  }
  if (!onlyTables) addText('prefs.json', JSON.stringify(prefs.value));
  addText('manifest.json', JSON.stringify(manifest, null, 2));
  zip.end();
  if (err) throw err;
  if (!onlyTables) setPrefs({ lastBackupAt: new Date().toISOString() });
  return new Blob(parts, { type: 'application/zip' });
}

function collectFileIds(rows: Row[], out: Set<string>) {
  for (const r of rows) {
    for (const k of ['fileId', 'coverFileId', 'imageId', 'logoId']) if (r[k]) out.add(r[k]);
    for (const k of ['photoIds', 'attachmentIds']) for (const id of r[k] || []) out.add(id);
  }
}

export interface ImportPreview {
  manifest: Manifest;
  tables: Record<string, Row[]>;
  files: Map<string, Uint8Array>;
  prefs: any | null;
  warnings: string[];
}

export class BackupError extends Error {}

/** Read and validate a backup file. Changes nothing yet. */
export async function readBackup(file: File): Promise<ImportPreview> {
  const buf = new Uint8Array(await file.arrayBuffer());
  const entries: Record<string, Uint8Array> = await new Promise((res, rej) =>
    unzip(buf, (e, d) => (e ? rej(new BackupError('This file is not a valid VEDA backup (it could not be opened as an archive).')) : res(d))),
  );
  if (!entries['manifest.json']) throw new BackupError('This archive has no manifest.json, so it is not a VEDA backup.');
  let manifest: Manifest;
  try {
    manifest = JSON.parse(strFromU8(entries['manifest.json']));
  } catch {
    throw new BackupError('The backup manifest is damaged.');
  }
  if (manifest.format !== BACKUP_FORMAT) throw new BackupError('This file is not a VEDA backup.');
  if (manifest.formatVersion > BACKUP_VERSION)
    throw new BackupError(`This backup was made by a newer version of VEDA (format ${manifest.formatVersion}). Update VEDA, then import again.`);

  const warnings: string[] = [];
  const tables: Record<string, Row[]> = {};
  for (const n of TABLE_NAMES) {
    const e = entries[`data/${n}.json`];
    if (!e) continue;
    try {
      const rows = JSON.parse(strFromU8(e));
      if (!Array.isArray(rows)) throw new Error();
      tables[n] = rows.filter((r) => r && typeof r.id === 'string');
      if (tables[n].length !== rows.length) warnings.push(`${rows.length - tables[n].length} unreadable ${n} record(s) will be skipped.`);
    } catch {
      throw new BackupError(`The ${n} data in this backup is damaged.`);
    }
  }
  const files = new Map<string, Uint8Array>();
  for (const meta of tables.files || []) {
    const bytes = entries[`files/${meta.id}`];
    if (!bytes) { warnings.push(`File "${meta.name}" is missing from the backup.`); continue; }
    if (meta.size != null && bytes.length !== meta.size) { warnings.push(`File "${meta.name}" looks damaged and will be skipped.`); continue; }
    files.set(meta.id, bytes);
  }
  let p = null;
  if (entries['prefs.json']) try { p = JSON.parse(strFromU8(entries['prefs.json'])); } catch { warnings.push('Settings in the backup could not be read and will be kept as they are.'); }
  return { manifest: migrate(manifest), tables, files, prefs: p, warnings };
}

/** Future schema upgrades of old backups go here. */
function migrate(m: Manifest): Manifest {
  return m;
}

/** Apply a validated backup in a single transaction. A failure changes nothing. */
export async function applyBackup(p: ImportPreview, mode: 'replace' | 'merge') {
  const fileRows = (p.tables.files || [])
    .filter((m) => p.files.has(m.id))
    .map((m) => ({ ...m, blob: new Blob([p.files.get(m.id)! as BlobPart], { type: m.mime || '' }) }));
  const names = TABLE_NAMES.filter((n) => n in p.tables);
  const all = TABLE_NAMES.map((n) => table(n));
  await (db as any).transaction('rw', all, async () => {
    if (mode === 'replace') {
      const toClear = p.manifest.scope === 'all' ? TABLE_NAMES : names;
      for (const n of toClear) await table(n).clear();
    }
    for (const n of names) {
      const rows: any[] = n === 'files' ? fileRows : p.tables[n];
      const t: any = table(n);
      if (mode === 'replace') await t.bulkPut(rows);
      else {
        const existing = new Set(((await t.bulkGet(rows.map((r: any) => r.id))) as any[]).filter(Boolean).map((r: any) => r.id));
        await t.bulkAdd(rows.filter((r: any) => !existing.has(r.id)));
      }
    }
  });
  if (mode === 'replace' && p.prefs) setPrefs({ ...DEFAULT_PREFS, ...p.prefs });
}

export function backupFileName() {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `veda-backup-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}.veda`;
}
