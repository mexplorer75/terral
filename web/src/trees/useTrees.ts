import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SceneXZ } from "../geo/frame";
import { type Edit, getTrees, saveEdits } from "./api";
import { commit, detected, type History, merge, redo, type SceneTree, start, undo } from "./edits";

const SAVE_MS = 500; // pausa tras el último cambio antes de guardar

/** Árboles de la parcela con las correcciones aplicadas, que se guardan solas. */
export function useTrees(parcelId: number, ring: SceneXZ[], ready: boolean) {
  const [found, setFound] = useState<SceneTree[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [history, setHistory] = useState<History>(() => start([]));
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState<Edit[]>(history.edits);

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
        await saveEdits(parcelId, sent);
        stored.current = sent;
        setSaved(sent);
        setSaveError(null);
      } catch (e) {
        setSaveError((e as Error).message);
      }
    });
  }, [parcelId]);

  // Se buscan en la foto: se piden cuando el servidor ya la tiene. `attempt` solo sirve para volver a pedirlo.
  useEffect(() => {
    if (!ready) return;
    const ctl = new AbortController();
    setFound(null);
    setError(null);
    queue.current
      .then(() => getTrees(parcelId, ctl.signal))
      .then(
        (r) => {
          if (ctl.signal.aborted) return;
          latest.current = stored.current = r.edits;
          setSaved(r.edits);
          setSaveError(null);
          setHistory(start(r.edits));
          setFound(detected(r.trees));
        },
        (e: Error) => {
          if (!ctl.signal.aborted) setError(e.message);
        },
      );
    return () => {
      ctl.abort();
      save(); // lo que quedara por guardar al cambiar de parcela
    };
  }, [parcelId, ready, attempt, save]);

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
    trees: useMemo(() => found && merge(found, edits, ring), [found, edits, ring]),
    error,
    retry: useCallback(() => setAttempt((n) => n + 1), []),
    edits,
    /** Los cambios seguidos con el mismo `gesture` se deshacen de una vez. */
    edit: useCallback(
      (change: (edits: Edit[]) => Edit[], gesture?: string) =>
        setHistory((h) => commit(h, change(h.edits), gesture)),
      [],
    ),
    undo: useCallback(() => setHistory(undo), []),
    redo: useCallback(() => setHistory(redo), []),
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    dirty,
    saveError,
    save,
  };
}

export type TreesState = ReturnType<typeof useTrees>;
