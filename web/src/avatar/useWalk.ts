import { useCallback, useEffect, useRef, useState } from "react";
import type { CameraApi } from "../scene/CameraRig";
import type { Who } from "./avatars";
import type { Orders } from "./walk";

const STILL: Orders = { ahead: 0, right: 0, up: 0, run: false };

/** Entrar a pie, salir y cambiar de vista. */
export function useWalk(camera: CameraApi | null, active: boolean) {
  const [state, setState] = useState<"no" | "preparando" | "listo" | "sin-sitio">("no");
  const [first, setFirst] = useState(false);
  const [who, setWho] = useState<Who>("persona");
  const stick = useRef<Orders>(STILL);
  const wake = useRef<(() => void) | null>(null);

  const start = useCallback((as: Who) => {
    setWho(as);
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
  /** Cambia de personaje sin salir de donde se está. */
  const change = useCallback((as: Who) => {
    stick.current = STILL;
    setFirst(false);
    setWho(as);
  }, []);
  return {
    who,
    change,
    wake,
    onMove,
    state,
    on: state !== "no",
    first,
    stick,
    start,
    leave,
    onReady,
    onView,
  };
}
