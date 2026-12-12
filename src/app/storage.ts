import { useEffect, useState } from 'preact/hooks';
import { liveQuery } from 'dexie';
import { table } from '../data/db';

export interface Estimate { usage: number; quota: number; persisted: boolean }

export async function estimate(): Promise<Estimate | null> {
  try {
    const e = await navigator.storage?.estimate?.();
    const persisted = (await navigator.storage?.persisted?.()) || false;
    if (!e) return null;
    return { usage: e.usage || 0, quota: e.quota || 0, persisted };
  } catch {
    return null;
  }
}

/** Ask the browser not to evict VEDA's data under storage pressure. */
export async function requestPersistence(): Promise<boolean> {
  try {
    if (!navigator.storage?.persist) return false;
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

export function useStorageEstimate() {
  const [e, setE] = useState<Estimate | null>(null);
  useEffect(() => {
    let alive = true;
    const refresh = () => estimate().then((v) => alive && setE(v));
    refresh();
    // refresh whenever files change
    const sub = liveQuery(() => table('files').count()).subscribe({ next: refresh });
    return () => { alive = false; sub.unsubscribe(); };
  }, []);
  return e;
}
