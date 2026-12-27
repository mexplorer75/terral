import type { SceneXZ } from "../geo/frame";
import type { HeightField } from "../scene/heightField";
import { away, terraced } from "../scene/terraces";
import type { Item, Road, Terrace } from "./api";
import { curve } from "./shape";

/** Bancal cuya línea pasa a menos de `slack` metros de un punto. */
export function terraceAt(items: Item[], [x, z]: SceneXZ, slack = 2.5) {
  let [found, least]: [Item | null, number] = [null, slack];
  for (const i of items) {
    const d = i.kind === "bancal" ? away(i.points, x, z) : Infinity;
    if (d < least) [found, least] = [i, d];
  }
  return found;
}

/** Lo que da forma al terreno, como texto para saber si ha cambiado. Vacío si no hay bancales. */
export function reliefKey(items: Item[]): string {
  const terraces = items.filter((i) => i.kind === "bancal");
  return terraces.length ? JSON.stringify([terraces, items.filter((i) => i.kind === "camino")]) : "";
}

export function withRelief(field: HeightField, key: string): HeightField {
  if (!key) return field;
  const [terraces, roads] = JSON.parse(key) as [Terrace[], Road[]];
  return terraced(
    field,
    terraces,
    roads.map((r) => ({ line: curve(r.points, 3), half: r.width_m / 2 + 0.3 })),
  );
}
