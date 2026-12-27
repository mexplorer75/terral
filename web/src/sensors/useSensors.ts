import { useCallback, useEffect, useState } from "react";
import { getKinds, getSensors, type Kind, type Sensor } from "./api";

const EVERY_MS = 15_000;

/** Sensores de la parcela. Mientras se mira la escena, pregunta cada poco si hay lecturas nuevas. */
export function useSensors(parcelId: number, active: boolean) {
  const [sensors, setSensors] = useState<Sensor[] | null>(null);
  const [kinds, setKinds] = useState<Kind[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [now, setNow] = useState(Date.now);

  // `attempt` sirve para volver a pedirlo ya: al reintentar y después de cada cambio.
  useEffect(() => {
    if (!active) return;
    const ctl = new AbortController();
    const { signal } = ctl;
    let timer: ReturnType<typeof setTimeout>;
    const ask = async () => {
      try {
        if (!document.hidden) {
          const [all, known] = await Promise.all([getSensors(parcelId, signal), getKinds(signal)]);
          if (signal.aborted) return;
          setSensors(all);
          setKinds((old) => (old.length ? old : known));
          setError(null);
        }
      } catch (e) {
        if (signal.aborted) return;
        setError((e as Error).message);
      }
      setNow(Date.now());
      timer = setTimeout(ask, EVERY_MS);
    };
    ask();
    const shown = () => {
      if (document.hidden) return;
      clearTimeout(timer);
      ask();
    };
    document.addEventListener("visibilitychange", shown);
    return () => {
      ctl.abort();
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", shown);
    };
  }, [parcelId, active, attempt]);

  /** Enseña ya un cambio propio, sin esperar a la siguiente pregunta. */
  const put = useCallback((s: Sensor) => {
    setSensors((all) => {
      const at = all?.findIndex((o) => o.id === s.id) ?? -1;
      return all && at >= 0 ? all.with(at, s) : [...(all ?? []), s];
    });
    setAttempt((n) => n + 1);
  }, []);
  const drop = useCallback((id: number) => {
    setSensors((all) => all?.filter((s) => s.id !== id) ?? null);
    setAttempt((n) => n + 1);
  }, []);

  return { sensors, kinds, error, now, put, drop, retry: useCallback(() => setAttempt((n) => n + 1), []) };
}

export type SensorsState = ReturnType<typeof useSensors>;
