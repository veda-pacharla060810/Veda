import { useEffect, useState, useRef } from 'preact/hooks';
import { liveQuery } from 'dexie';

/** Subscribe to a Dexie query; re-renders whenever the underlying data changes (also across tabs). */
export function useLive<T>(query: () => Promise<T> | T, deps: any[] = [], initial?: T): T | undefined {
  const [value, setValue] = useState<T | undefined>(initial);
  useEffect(() => {
    const sub = liveQuery(query).subscribe({
      next: (v) => setValue(v as T),
      error: (e) => console.error('[veda] query failed', e),
    });
    return () => sub.unsubscribe();
  }, deps);
  return value;
}

/** Re-render on an interval (clock, countdowns). */
export function useTick(ms: number) {
  const [t, setT] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setT(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return t;
}

export function useObjectUrl(blob?: Blob | null) {
  const [url, setUrl] = useState<string>('');
  useEffect(() => {
    if (!blob) return setUrl('');
    const u = URL.createObjectURL(blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);
  return url;
}

export function useDebounced<T>(v: T, ms = 200) {
  const [d, setD] = useState(v);
  useEffect(() => {
    const id = setTimeout(() => setD(v), ms);
    return () => clearTimeout(id);
  }, [v, ms]);
  return d;
}

export function usePrevious<T>(v: T) {
  const r = useRef<T | undefined>(undefined);
  useEffect(() => {
    r.current = v;
  });
  return r.current;
}
