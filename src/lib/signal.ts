import { useEffect, useState } from 'preact/hooks';

/** Tiny reactive value (no dependency on @preact/signals). */
export interface Signal<T> {
  value: T;
  subscribe(fn: (v: T) => void): () => void;
}

let currentEffect: (() => void) | null = null;

export function signal<T>(initial: T): Signal<T> {
  let v = initial;
  const subs = new Set<(v: T) => void>();
  const effects = new Set<() => void>();
  return {
    get value() {
      if (currentEffect) effects.add(currentEffect);
      return v;
    },
    set value(next: T) {
      if (Object.is(next, v)) return;
      v = next;
      subs.forEach((f) => f(v));
      effects.forEach((e) => e());
    },
    subscribe(fn) {
      subs.add(fn);
      return () => subs.delete(fn);
    },
  };
}

export function effect(fn: () => void) {
  const run = () => {
    const prev = currentEffect;
    currentEffect = run;
    try {
      fn();
    } finally {
      currentEffect = prev;
    }
  };
  run();
}

export function useSignal<T>(s: Signal<T>): T {
  const [, force] = useState(0);
  useEffect(() => s.subscribe(() => force((n) => n + 1)), [s]);
  return s.value;
}
