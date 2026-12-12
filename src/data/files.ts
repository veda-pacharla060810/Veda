import { db, table, uid, type Row } from './db';

/**
 * The single file pipeline. Every upload (photos, attachments, study materials,
 * logos) is stored once in `files`; everything else stores only the file id.
 */
export interface FileRow extends Row { blob: Blob; name: string; mime: string; size: number; sha256: string }

export class StorageFullError extends Error {
  constructor() { super('Your browser storage for VEDA is full. Free space by deleting large files, or export a backup and clear old data.'); }
}

async function sha256(blob: Blob): Promise<string> {
  try {
    if (!crypto?.subtle || blob.size > 300 * 1024 * 1024) return '';
    const buf = await blob.arrayBuffer();
    const hash = await crypto.subtle.digest('SHA-256', buf);
    return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    return '';
  }
}

export async function findDuplicate(file: Blob): Promise<FileRow | null> {
  const h = await sha256(file);
  if (!h) return null;
  return ((await table('files').where('sha256').equals(h).first()) as FileRow) || null;
}

export async function hasRoomFor(bytes: number): Promise<boolean> {
  try {
    const est = await navigator.storage?.estimate?.();
    if (!est || !est.quota) return true;
    return (est.usage || 0) + bytes < est.quota * 0.98;
  } catch {
    return true;
  }
}

export async function storeFile(file: File | Blob, name?: string): Promise<string> {
  if (!(await hasRoomFor(file.size))) throw new StorageFullError();
  const now = new Date().toISOString();
  const rec: FileRow = {
    id: uid(), createdAt: now, updatedAt: now,
    blob: file, name: name || (file as File).name || 'file', mime: file.type || guessMime(name || (file as File).name || ''),
    size: file.size, sha256: await sha256(file),
  };
  try {
    await table('files').add(rec);
  } catch (e: any) {
    if (e?.name === 'QuotaExceededError' || e?.inner?.name === 'QuotaExceededError') throw new StorageFullError();
    throw e;
  }
  return rec.id;
}

export async function getFile(id?: string | null): Promise<FileRow | undefined> {
  if (!id) return undefined;
  return (await table('files').get(id)) as FileRow | undefined;
}

/** Delete a file only if nothing references it any more. */
export async function releaseFile(id?: string | null) {
  if (!id) return;
  const refs = await countFileRefs(id);
  if (refs === 0) await table('files').delete(id);
}

const FILE_FIELDS: [string, string][] = [
  ['photos', 'fileId'], ['materials', 'fileId'], ['materials', 'coverFileId'], ['visionCards', 'fileId'],
  ['goals', 'imageId'], ['orgs', 'logoId'],
];
const FILE_LIST_FIELDS: [string, string][] = [['journal', 'photoIds'], ['notes', 'attachmentIds'], ['assignments', 'attachmentIds']];

export async function countFileRefs(id: string): Promise<number> {
  let n = 0;
  for (const [t, f] of FILE_FIELDS) n += await (db as any).table(t).filter((r: any) => r[f] === id).count();
  for (const [t, f] of FILE_LIST_FIELDS) n += await (db as any).table(t).filter((r: any) => (r[f] || []).includes(id)).count();
  return n;
}

export function guessMime(name: string): string {
  const ext = name.split('.').pop()?.toLowerCase() || '';
  return ({
    pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml',
    heic: 'image/heic', txt: 'text/plain', md: 'text/markdown', csv: 'text/csv',
    doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  } as Record<string, string>)[ext] || 'application/octet-stream';
}

export type FileKind = 'pdf' | 'slides' | 'doc' | 'sheet' | 'image' | 'text' | 'other';
export function kindOf(name: string, mime = ''): FileKind {
  const ext = name.split('.').pop()?.toLowerCase() || '';
  if (ext === 'pdf' || mime === 'application/pdf') return 'pdf';
  if (['ppt', 'pptx', 'key', 'odp'].includes(ext)) return 'slides';
  if (['doc', 'docx', 'odt', 'rtf', 'pages'].includes(ext)) return 'doc';
  if (['xls', 'xlsx', 'csv', 'ods', 'numbers'].includes(ext)) return 'sheet';
  if (mime.startsWith('image/') || ['png', 'jpg', 'jpeg', 'gif', 'webp', 'heic', 'svg', 'bmp'].includes(ext)) return 'image';
  if (['txt', 'md', 'markdown'].includes(ext) || mime.startsWith('text/')) return 'text';
  return 'other';
}

export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/** Downscale large photos before storing (keeps carousel/journal photos light). */
export async function shrinkImage(file: File, maxSide = 2400, quality = 0.88): Promise<Blob> {
  if (!file.type.startsWith('image/') || file.type === 'image/gif' || file.type === 'image/svg+xml') return file;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
    if (scale >= 1 && file.size < 2.5 * 1024 * 1024) return file;
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * scale);
    c.height = Math.round(bmp.height * scale);
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
    const out: Blob | null = await new Promise((r) => c.toBlob(r, 'image/jpeg', quality));
    return out && out.size < file.size ? new File([out], file.name.replace(/\.\w+$/, '.jpg'), { type: 'image/jpeg' }) : file;
  } catch {
    return file;
  }
}
