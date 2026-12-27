import { useThree } from "@react-three/fiber";
import { type RefObject, useEffect, useRef } from "react";
import { Raycaster, Vector2 } from "three";
import type { SceneXZ } from "../geo/frame";
import type { HeightField } from "./heightField";

const SLOP = 8; // píxeles que se perdonan en un toque
const TAP_MS = 700;

export type GroundAt = (clientX: number, clientY: number) => SceneXZ | null;

interface Props {
  field: HeightField;
  /** `at` es el punto del suelo, si lo hay, y `ray` la línea que pasa por el dedo. */
  onTap: (at: SceneXZ | null, ray: Raycaster) => void;
  /** Para saber desde fuera qué punto del suelo hay bajo el puntero. */
  groundAt?: RefObject<GroundAt | null>;
}

/** Avisa de los toques en la escena. Arrastrar sigue moviendo la cámara. */
export function GroundTap({ field, onTap, groundAt }: Props) {
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera);
  const now = useRef(onTap);
  now.current = onTap;

  useEffect(() => {
    const canvas = gl.domElement;
    const ray = new Raycaster();
    const down = new Map<number, PointerEvent>();
    let several = false;
    const ground: GroundAt = (x, y) => {
      const b = canvas.getBoundingClientRect();
      ray.setFromCamera(new Vector2(((x - b.x) / b.width) * 2 - 1, 1 - ((y - b.y) / b.height) * 2), camera);
      const { origin, direction } = ray.ray;
      const t = field.hit({ from: origin, way: direction });
      return t === null ? null : [origin.x + direction.x * t, origin.z + direction.z * t];
    };
    if (groundAt) groundAt.current = ground;
    const onDown = (e: PointerEvent) => {
      if (!down.size) several = false;
      down.set(e.pointerId, e);
      if (down.size > 1) several = true;
    };
    const onUp = (e: PointerEvent) => {
      const start = down.get(e.pointerId);
      down.delete(e.pointerId);
      if (!start || several || start.button !== 0 || e.timeStamp - start.timeStamp > TAP_MS) return;
      if (Math.hypot(e.clientX - start.clientX, e.clientY - start.clientY) > SLOP) return;
      now.current(ground(e.clientX, e.clientY), ray);
    };
    const onCancel = (e: PointerEvent) => down.delete(e.pointerId);
    canvas.addEventListener("pointerdown", onDown);
    addEventListener("pointerup", onUp);
    addEventListener("pointercancel", onCancel);
    return () => {
      if (groundAt) groundAt.current = null;
      canvas.removeEventListener("pointerdown", onDown);
      removeEventListener("pointerup", onUp);
      removeEventListener("pointercancel", onCancel);
    };
  }, [gl, camera, field, groundAt]);
  return null;
}
