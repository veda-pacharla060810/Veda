import { signal, useSignal } from './signal';

/**
 * Hash router (#/academic/materials?folder=x). GitHub Pages serves files, not
 * routes, so hash URLs are the only deep links that survive a refresh there.
 */
function parse() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [path, qs = ''] = raw.split('?');
  const parts = path.split('/').filter(Boolean).map(decodeURIComponent);
  const query = Object.fromEntries(new URLSearchParams(qs));
  return { parts, query, raw };
}

export const route = signal(parse());
window.addEventListener('hashchange', () => { route.value = parse(); });

export function navigate(path: string, query?: Record<string, string | undefined>) {
  const qs = query ? new URLSearchParams(Object.entries(query).filter(([, v]) => v != null && v !== '') as [string, string][]).toString() : '';
  location.hash = '/' + path.replace(/^\//, '') + (qs ? '?' + qs : '');
}

export function setQuery(patch: Record<string, string | undefined>) {
  const { parts, query } = route.value;
  navigate(parts.join('/'), { ...query, ...patch });
}

export const useRoute = () => useSignal(route);
