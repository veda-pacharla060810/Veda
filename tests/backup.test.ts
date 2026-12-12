import 'fake-indexeddb/auto';
import { describe, it, expect, beforeAll, vi } from 'vitest';

// minimal browser globals used by prefs/backup
const store: Record<string, string> = {};
vi.stubGlobal('localStorage', { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => (store[k] = v), removeItem: (k: string) => delete store[k] });

describe('backup round-trip', async () => {
  const { db, save, table } = await import('../src/data/db');
  const { storeFile } = await import('../src/data/files');
  const { link } = await import('../src/data/links');
  const { exportBackup, readBackup, applyBackup } = await import('../src/data/backup');

  beforeAll(async () => { await db.open(); });

  it('exports and restores records, files and links exactly', async () => {
    const bytes = new Uint8Array([37, 80, 68, 70, 1, 2, 3, 250]);
    const fileId = await storeFile(new Blob([bytes], { type: 'application/pdf' }), 'packet.pdf');
    const mat = await save('materials', { fileId, name: 'Review packet', fileName: 'packet.pdf', kind: 'pdf', tags: ['physics'] });
    const exam = await save('exams', { title: 'Physics final', date: '2027-05-20' });
    await link('exams', exam.id, 'materials', mat.id);
    await save('tasks', { title: 'Revise', status: 'open', due: '2028-02-29' });

    const blob = await exportBackup();
    const file = new File([await blob.arrayBuffer()], 'b.veda');

    for (const t of ['materials', 'exams', 'links', 'tasks', 'files'] as const) await table(t).clear();
    expect(await table('materials').count()).toBe(0);

    const preview = await readBackup(file);
    expect(preview.warnings).toEqual([]);
    expect(preview.manifest.counts.materials).toBe(1);
    await applyBackup(preview, 'replace');

    expect((await table('materials').toArray())[0].name).toBe('Review packet');
    expect((await table('links').toArray())[0].toId).toBe(mat.id);
    expect((await table('tasks').toArray())[0].due).toBe('2028-02-29');
    const f = await table('files').get(fileId);
    expect(new Uint8Array(await f!.blob.arrayBuffer())).toEqual(bytes);
  });

  it('merge keeps existing records and adds missing ones', async () => {
    const blob = await exportBackup();
    await save('tasks', { title: 'Only here', status: 'open' });
    const existing = (await table('tasks').toArray()).find((t) => t.title === 'Revise')!;
    await save('tasks', { id: existing.id, title: 'Revise (edited)' });
    const preview = await readBackup(new File([await blob.arrayBuffer()], 'b.veda'));
    await applyBackup(preview, 'merge');
    const titles = (await table('tasks').toArray()).map((t) => t.title).sort();
    expect(titles).toEqual(['Only here', 'Revise (edited)']);
  });

  it('rejects files that are not VEDA backups', async () => {
    await expect(readBackup(new File([new Uint8Array([1, 2, 3])], 'x.veda'))).rejects.toThrow(/not a valid VEDA backup/);
  });
});
