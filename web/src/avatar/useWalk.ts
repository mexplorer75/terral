import { useCallback, useEffect, useRef, useState } from "react";
import type { CameraApi } from "../scene/CameraRig";
import type { Orders } from "./walk";

const STILL: Orders = { ahead: 0, right: 0, run: false };

/** Entrar a pie, salir y cambiar de vista. */
export function useWalk(camera: CameraApi | null, active: boolean) {
  const [state, setState] = useState<"no" | "preparando" | "listo" | "sin-sitio">("no");
  const [first, setFirst] = useState(false);
  const stick = useRef<Orders>(STILL);
  const wake = useRef<(() => void) | null>(null);

  const start = useCallback(() => {
    stick.current = STILL;
    setFirst(false);
    setState("preparando");
  }, []);
  const leave = useCallback(() => {
    setState("no");
    camera?.recover();
  }, [camera]);
  // Al volver al mapa, o si el terreno se carga otra vez, ya hay quien mueve la cámara.
  useEffect(() => {
    if (!active) setState("no");
    return () => setState("no");
  }, [active, camera]);

  const onReady = useCallback((ok: boolean) => setState(ok ? "listo" : "sin-sitio"), []);
  const onView = useCallback(() => setFirst((f) => !f), []);
  const onMove = useCallback(() => wake.current?.(), []);
  return { wake, onMove, state, on: state !== "no", first, stick, start, leave, onReady, onView };
}
