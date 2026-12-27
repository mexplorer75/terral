import { useCallback, useEffect, useRef, useState } from "react";
import { commit, type History, redo, start, undo } from "./history";

const SAVE_MS = 500; // pausa tras el último cambio antes de guardar

interface Source<T, E> {
  /** Lo guardado y, si hace falta, algo más que venga en la misma respuesta. */
  load: (signal: AbortSignal) => Promise<{ items: T[]; extra: E }>;
  store: (items: T[]) => Promise<unknown>;
}

/** Lista de una parcela que se cambia en pantalla y se guarda sola. `source` tiene que ser estable. */
export function useSavedList<T, E>({ load, store }: Source<T, E>, ready: boolean) {
  const [extra, setExtra] = useState<E | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [history, setHistory] = useState<History<T>>(() => start([]));
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState<T[]>(history.edits);

  // Lo último que hay que guardar y lo último guardado, para usarlos fuera del dibujado.
  const latest = useRef(history.edits);
  const stored = useRef(history.edits);
  // Se guarda de uno en uno y en orden: gana siempre el último cambio.
  const queue = useRef(Promise.resolve());
  const { edits } = history;

  const save = useCallback(() => {
    queue.current = queue.current.then(async () => {
      const sent = latest.current;
      if (sent === stored.current) return;
      try {
        await store(sent);
        stored.current = sent;
        setSaved(sent);
        setSaveError(null);
      } catch (e) {
        setSaveError((e as Error).message);
      }
    });
  }, [store]);

  // `attempt` solo sirve para volver a pedirlo.
  useEffect(() => {
    if (!ready) return;
    const ctl = new AbortController();
    setExtra(null);
    setError(null);
    queue.current
      .then(() => load(ctl.signal))
      .then(
        (r) => {
          if (ctl.signal.aborted) return;
          latest.current = stored.current = r.items;
          setSaved(r.items);
          setSaveError(null);
          setHistory(start(r.items));
          setExtra(r.extra);
        },
        (e: Error) => {
          if (!ctl.signal.aborted) setError(e.message);
        },
      );
    return () => {
      ctl.abort();
      save(); // lo que quedara por guardar al cambiar de parcela
    };
  }, [load, ready, attempt, save]);

  useEffect(() => {
    latest.current = edits;
    if (edits === stored.current) return;
    const timer = setTimeout(save, SAVE_MS);
    return () => clearTimeout(timer);
  }, [edits, save]);

  const dirty = edits !== saved;
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, [dirty]);

  return {
    /** `null` hasta que llega lo guardado: antes no se puede cambiar nada. */
    extra,
    error,
    retry: useCallback(() => setAttempt((n) => n + 1), []),
    edits,
    /** Los cambios seguidos con el mismo `gesture` se deshacen de una vez. */
    edit: useCallback(
      (change: (edits: T[]) => T[], gesture?: string) =>
        setHistory((h) => commit(h, change(h.edits), gesture)),
      [],
    ),
    undo: useCallback(() => setHistory((h) => undo(h)), []),
    redo: useCallback(() => setHistory((h) => redo(h)), []),
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    dirty,
    saveError,
    save,
  };
}
