import type { SceneXZ } from "../geo/frame";
import { newId } from "../history";
import { formatArea, formatDecimal, formatLength, selfCrosses } from "../parcels/draft";
import { inside } from "../trees/edits";
import type { Item, Kind } from "./api";

export const LABEL: Record<Kind, string> = {
  camino: "Camino",
  balsa: "Balsa",
  caseta: "Caseta",
  valla: "Valla",
  bancal: "Bancal",
};
export const LEAST: Record<Kind, number> = { camino: 2, balsa: 3, caseta: 1, valla: 2, bancal: 2 };

type Shaped<K extends Kind> = Extract<Item, { kind: K }>;
type Options<K extends Kind> = Omit<Shaped<K>, "id" | "points" | "closed" | "x" | "z">;
const DEFAULTS: { [K in Kind]: Options<K> } = {
  camino: { kind: "camino", width_m: 4, surface: "tierra" },
  balsa: { kind: "balsa", height_m: 0.6, edge: "lamina" },
  caseta: { kind: "caseta", width_m: 4, length_m: 6, height_m: 2.6, angle_deg: 0, roof: "teja" },
  valla: { kind: "valla", height_m: 2 },
  bancal: { kind: "bancal", edge: "muro", height_m: null },
};

/** Lo que se está dibujando. */
export interface Draft {
  kind: Kind;
  points: SceneXZ[];
  closed: boolean;
}

/** Elemento nuevo, con las medidas del último de su tipo. `null` si aún faltan puntos o el borde se cruza. */
export function fromDraft({ kind, points, closed }: Draft, items: Item[], id = newId()): Item | null {
  if (points.length < LEAST[kind]) return null;
  const like = { ...DEFAULTS[kind], ...items.findLast((i) => i.kind === kind), id };
  const item = (
    kind === "caseta"
      ? { ...like, x: points[0]?.[0], z: points[0]?.[1] }
      : { ...like, points, ...(kind === "valla" && { closed }) }
  ) as Item;
  return valid(item) ? item : null;
}

export const pointsOf = (i: Item): SceneXZ[] => (i.kind === "caseta" ? [[i.x, i.z]] : i.points);

export const movePoint = (i: Item, at: number, p: SceneXZ): Item =>
  i.kind === "caseta" ? { ...i, x: p[0], z: p[1] } : { ...i, points: i.points.with(at, p) };

export function areaOf(p: SceneXZ[]) {
  let twice = 0;
  p.forEach((a, i) => {
    const b = p[(i + 1) % p.length] as SceneXZ;
    twice += a[0] * b[1] - b[0] * a[1];
  });
  return twice / 2;
}

const lengthOf = (p: SceneXZ[]) =>
  p.slice(1).reduce((sum, b, i) => {
    const a = p[i] as SceneXZ;
    return sum + Math.hypot(b[0] - a[0], b[1] - a[1]);
  }, 0);

/** El servidor rechaza una balsa que se cruza: no se deja llegar a ella. */
export const valid = (i: Item) =>
  i.kind !== "balsa" || (Math.abs(areaOf(i.points)) >= 1.5 && !selfCrosses(i.points));

export function sizeOf(i: Item): string {
  switch (i.kind) {
    case "caseta":
      return `${formatDecimal(i.width_m, 1)} × ${formatDecimal(i.length_m, 1)} m`;
    case "balsa":
      return formatArea(Math.abs(areaOf(i.points)));
    default: {
      const closed = i.kind === "valla" && i.closed && i.points[0];
      return formatLength(lengthOf(closed ? [...i.points, closed] : i.points));
    }
  }
}

const near = ([px, pz]: SceneXZ, [ax, az]: SceneXZ, [bx, bz]: SceneXZ) => {
  const [dx, dz] = [bx - ax, bz - az];
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(px - ax - dx * t, pz - az - dz * t);
};

/** Dice si un punto queda ocupado por algo construido: ahí no puede haber un árbol. Las vallas y los bancales no ocupan. */
export function occupied(items: Item[]): (x: number, z: number) => boolean {
  const zones = items.flatMap((i) => {
    if (i.kind === "valla" || i.kind === "bancal") return [];
    const margin =
      i.kind === "camino" ? i.width_m / 2 : i.kind === "balsa" ? 1.2 : Math.hypot(i.width_m, i.length_m) / 2;
    const p = pointsOf(i);
    const [xs, zs] = [p.map((q) => q[0]), p.map((q) => q[1])];
    // Primero un rectángulo que lo abarca: casi todos los árboles se descartan ahí.
    const box = [
      Math.min(...xs) - margin,
      Math.max(...xs) + margin,
      Math.min(...zs) - margin,
      Math.max(...zs) + margin,
    ] as const;
    const path = i.kind === "balsa" ? [...p, p[0] as SceneXZ] : p;
    const within = (x: number, z: number) => {
      if (i.kind === "caseta") {
        const a = (i.angle_deg * Math.PI) / 180;
        const [dx, dz] = [x - i.x, z - i.z];
        const [u, v] = [dx * Math.cos(a) - dz * Math.sin(a), dx * Math.sin(a) + dz * Math.cos(a)];
        return Math.abs(u) <= i.width_m / 2 && Math.abs(v) <= i.length_m / 2;
      }
      if (i.kind === "balsa" && inside(path, x, z)) return true;
      return path.slice(1).some((b, k) => near([x, z], path[k] as SceneXZ, b) <= margin);
    };
    return [{ box, within }];
  });
  return (x, z) =>
    zones.some(({ box, within }) => x >= box[0] && x <= box[1] && z >= box[2] && z <= box[3] && within(x, z));
}
