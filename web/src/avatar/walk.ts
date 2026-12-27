import { MathUtils } from "three";
import { advance, RUN, WALK } from "./gait";
import type { Place } from "./obstacles";

/** Lo que se le pide al que camina. `ahead` y `right`, de -1 a 1, respecto a donde mira la cámara. */
export interface Orders {
  ahead: number;
  right: number;
  /** Subir (1) o bajar (-1), para el que vuela. */
  up: number;
  run: boolean;
}

export interface Walk {
  x: number;
  y: number;
  z: number;
  /** Hacia dónde va el cuerpo, en radianes: 0 es el sur (+z) y π/2, el este. */
  heading: number;
  speed: number;
  /** Lo que avanza de verdad: contra una pared no se corre en el sitio. De aquí sale el paso. */
  pace: number;
  phase: number;
}

const { damp } = MathUtils;
export const shortest = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Avanza `dt` segundos. `view` es hacia dónde mira la cámara, medido como `heading`. Da `false` si ya está quieto. */
export function move(w: Walk, o: Orders, view: number, dt: number, place: Place): boolean {
  const push = Math.min(1, Math.hypot(o.ahead, o.right));
  const wanted = push * (o.run ? RUN : WALK);
  if (push > 0) {
    const to = view + Math.atan2(-o.right, o.ahead);
    w.heading += shortest(to - w.heading) * (1 - Math.exp(-10 * dt));
  }
  w.speed = damp(w.speed, wanted, wanted > w.speed ? 6 : 10, dt);
  if (!push && w.speed < 0.03) w.speed = 0;

  let gone = 0;
  if (w.speed) {
    const step = w.speed * dt;
    const to = place.settle(w.x + Math.sin(w.heading) * step, w.z + Math.cos(w.heading) * step);
    // Lo que empuja un estorbo no puede dar un salto.
    if (to && Math.hypot(to[0] - w.x, to[1] - w.z) <= step * 1.5 + 0.02) {
      gone = Math.hypot(to[0] - w.x, to[1] - w.z);
      [w.x, w.z] = to;
    }
  }
  w.pace = w.speed ? damp(w.pace, Math.min(gone / dt, w.speed), 14, dt) : 0;
  if (w.speed) w.phase = advance(w.phase, w.pace, dt);
  const y = place.floor(w.x, w.z);
  const before = w.y;
  // Un muro de bancal se sube o se baja de un salto corto.
  const jump = Math.abs(y - w.y);
  if (!Number.isNaN(y)) w.y = jump > 5 ? y : damp(w.y, y, jump > 0.3 ? 10 : 18, dt);
  return push > 0 || w.speed > 0 || Math.abs(w.y - before) > 1e-4;
}

/**
 * Lo lejos que puede ir la cámara desde la cabeza, como mucho `far`. La paran el suelo, las casetas y las balsas. Las
 * hojas no: se apartan solas (`trees/peek.ts`).
 */
export function clearance(
  place: Place,
  from: readonly [number, number, number],
  way: readonly [number, number, number],
  far: number,
) {
  const at = (d: number) => [from[0] + way[0] * d, from[1] + way[1] * d, from[2] + way[2] * d] as const;
  let solid = 0.4;
  while (solid < far && !place.blocks(...at(solid + 0.25))) solid += 0.2;
  return Math.min(solid, far);
}
