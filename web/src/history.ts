/** Lista que se cambia entera, con deshacer y rehacer. */
export interface History<T> {
  past: T[][];
  edits: T[];
  future: T[][];
  /** Gesto en curso: arrastrar algo o mover una barra es un solo paso al deshacer. */
  gesture: string | null;
}

export const start = <T>(edits: T[]): History<T> => ({ past: [], edits, future: [], gesture: null });

export const commit = <T>(h: History<T>, edits: T[], gesture: string | null = null): History<T> => ({
  past: gesture !== null && gesture === h.gesture ? h.past : [...h.past, h.edits],
  edits,
  future: [],
  gesture,
});

export function undo<T>(h: History<T>): History<T> {
  const prev = h.past.at(-1);
  return prev ? { past: h.past.slice(0, -1), edits: prev, future: [h.edits, ...h.future], gesture: null } : h;
}

export function redo<T>(h: History<T>): History<T> {
  const [next, ...future] = h.future;
  return next ? { past: [...h.past, h.edits], edits: next, future, gesture: null } : h;
}

export const newId = (): string =>
  crypto.randomUUID?.() ?? `n${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
