import type { Vector3 } from "three";
import type { HeightField } from "../scene/heightField";
import type { SceneTree } from "./edits";

export interface Line {
  from: Vector3;
  /** De longitud 1. */
  way: Vector3;
}

/** Altura del centro de la copa sobre el suelo, en fracción de la del árbol. */
export const CROWN = 0.58;

/** Distancia a la que una línea entra en la copa, agrandada `grow` metros, o `null` si no la toca. */
export function crownHit({ from, way }: Line, t: SceneTree, ground: number, grow = 0): number | null {
  const r = t.radius_m + grow;
  const h = t.height_m * 0.45 + grow;
  // En un espacio donde la copa es una esfera de radio 1.
  const [ox, oy, oz] = [(from.x - t.x) / r, (from.y - ground - t.height_m * CROWN) / h, (from.z - t.z) / r];
  const [dx, dy, dz] = [way.x / r, way.y / h, way.z / r];
  const a = dx * dx + dy * dy + dz * dz;
  const b = ox * dx + oy * dy + oz * dz;
  const c = ox * ox + oy * oy + oz * oz - 1;
  const root = b * b - a * c;
  if (root < 0) return null;
  const at = (-b - Math.sqrt(root)) / a;
  return at > 0 ? at : null;
}

/**
 * Árbol señalado: el primero que toca la línea o, si no toca ninguno, el más centrado de los que pasan a menos de
 * `slack` radianes. Un árbol lejano mide unos pocos píxeles y sin ese margen no se acierta con el dedo.
 */
export function pick(line: Line, trees: SceneTree[], field: HeightField, slack: number): SceneTree | null {
  const wall = field.hit(line) ?? Infinity;
  let first: SceneTree | null = null;
  let nearest = Infinity;
  let close: SceneTree | null = null;
  let least = Infinity;
  for (const t of trees) {
    const ground = field.heightAt(t.x, t.z);
    const [cx, cy, cz] = [t.x - line.from.x, ground + t.height_m * CROWN - line.from.y, t.z - line.from.z];
    const along = cx * line.way.x + cy * line.way.y + cz * line.way.z;
    if (along <= 0 || along - t.radius_m > wall) continue;
    const at = crownHit(line, t, ground);
    if (at !== null) {
      if (at < nearest) {
        nearest = at;
        first = t;
      }
    } else if (!first && crownHit(line, t, ground, along * slack) !== null) {
      const off = Math.sqrt(Math.max(0, cx * cx + cy * cy + cz * cz - along * along)) / along;
      if (off < least) {
        least = off;
        close = t;
      }
    }
  }
  return first ?? close;
}
