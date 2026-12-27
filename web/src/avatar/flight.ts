import { MathUtils } from "three";
import type { Place } from "./obstacles";
import { type Orders, shortest, type Walk } from "./walk";

export const CRUISE = 10; // m/s
export const DASH = 24;
const RISE = 6; // m/s al subir o bajar
const CLEAR = 1.2; // metros que deja sobre lo que tiene debajo
const CEILING = 300; // sobre el suelo

export interface Flight extends Walk {
  /** Velocidad hacia arriba. */
  rise: number;
  /** Inclinación en los giros, en radianes. */
  bank: number;
  /** De planear (0) a batir las alas a fondo (1). */
  beat: number;
  /** De avanzar (0) a cernirse en el sitio (1). */
  hover: number;
  /** Segundos en el aire: alterna aleteos y planeos. */
  clock: number;
}

const { damp, clamp, lerp } = MathUtils;

/**
 * Vuela `dt` segundos. No choca: pasa por encima de lo que encuentra. Da `false` si no hace falta seguir dibujando, que
 * solo ocurre parado y con `calm`, para quien pide menos movimiento.
 */
export function fly(f: Flight, o: Orders, view: number, dt: number, place: Place, calm = false): boolean {
  const push = Math.min(1, Math.hypot(o.ahead, o.right));
  const top = o.run ? DASH : CRUISE;
  let turn = 0;
  if (push > 0) {
    const away = shortest(view + Math.atan2(-o.right, o.ahead) - f.heading);
    // Parado se da la vuelta en el sitio; lanzado, describe una curva.
    turn = clamp(away * 3, -1, 1) * lerp(3, 1.5, Math.min(1, f.speed / CRUISE));
    f.heading += turn * dt;
  }
  f.speed = damp(f.speed, push * top, push ? 1.8 : 1.4, dt);
  if (!push && f.speed < 0.05) f.speed = 0;
  f.pace = f.speed;
  f.bank = damp(f.bank, -turn * 0.42 * Math.min(1, f.speed / 6), 4, dt);
  f.rise = damp(f.rise, clamp(o.up, -1, 1) * RISE * (o.run ? 1.6 : 1), 3.5, dt);
  if (!o.up && Math.abs(f.rise) < 0.02) f.rise = 0;

  const [vx, vz] = [Math.sin(f.heading) * f.speed, Math.cos(f.heading) * f.speed];
  // En el borde del terreno se resbala por él.
  for (const [x, z] of [
    [f.x + vx * dt, f.z + vz * dt],
    [f.x + vx * dt, f.z],
    [f.x, f.z + vz * dt],
  ] as const)
    if (!Number.isNaN(place.floor(x, z))) {
      [f.x, f.z] = [x, z];
      break;
    }

  // Mira un poco por delante para remontar a tiempo árboles, tejados y cuestas.
  const under = [0, 0.3, 0.6, 0.9].map((t) => place.over(f.x + vx * t, f.z + vz * t));
  const low = Math.max(...under.filter((y) => !Number.isNaN(y))) + CLEAR;
  f.y += f.rise * dt;
  const climbing = f.y < low;
  if (climbing) {
    f.y = Math.max(damp(f.y, low, 5, dt), (under[0] ?? low) + 0.4);
    f.rise = Math.max(0, f.rise);
  }
  f.y = Math.min(f.y, place.floor(f.x, f.z) + CEILING);

  f.clock += dt;
  f.hover = damp(f.hover, f.speed < 3 ? 1 : 0, 3, dt);
  const effort = f.speed < 3 || climbing || f.rise > 0.5 || o.run || f.speed < push * top * 0.8;
  const gliding = !effort && (f.rise < -0.5 || f.clock % 5 > 1.6);
  f.beat = damp(f.beat, gliding ? 0 : 1, 5, dt);
  if (calm && !push && !o.up && !f.speed && !f.rise && !climbing && Math.abs(f.bank) < 0.01) {
    f.beat = 0;
    return false;
  }
  f.phase = (f.phase + dt * lerp(3.6, 5, f.hover)) % 1;
  return true;
}
