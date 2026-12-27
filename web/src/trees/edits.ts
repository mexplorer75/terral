import type { SceneXZ } from "../geo/frame";
import type { Edit, Tree, TreeSize } from "./api";

/** Árbol de la escena: lo detectado con las correcciones ya aplicadas. */
export interface SceneTree extends Tree {
  id: string;
  origin: [x: number, z: number] | null;
  edited: boolean;
}

export const detected = (trees: Tree[]): SceneTree[] =>
  trees.map((t) => ({ ...t, id: `${t.x},${t.z}`, origin: [t.x, t.z], edited: false }));

/** Si un punto está dentro de un contorno. */
export function inside(ring: SceneXZ[], x: number, z: number) {
  let odd = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[i] as SceneXZ;
    const [bx, bz] = ring[j] as SceneXZ;
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) odd = !odd;
  }
  return odd;
}

/**
 * Aplica las correcciones. Si una búsqueda nueva ha movido un poco un árbol corregido, se reconoce por cercanía. Lo
 * que haya quedado fuera de la linde no se enseña, pero se conserva por si el contorno vuelve.
 */
export function merge(found: SceneTree[], edits: Edit[], ring: SceneXZ[]): SceneTree[] {
  if (!edits.length) return found;
  const byId = new Map(found.map((t) => [t.id, t]));
  const replaced = new Set<string>();
  const loose: Edit[] = [];
  for (const e of edits) {
    if (byId.has(e.id)) replaced.add(e.id);
    else if (e.origin) loose.push(e);
  }
  for (const { origin } of loose) {
    let best: SceneTree | null = null;
    let least = Infinity;
    for (const t of found) {
      const d = Math.hypot(t.x - (origin?.[0] ?? 0), t.z - (origin?.[1] ?? 0));
      if (d < least && d < Math.max(1, t.radius_m * 0.75) && !replaced.has(t.id)) {
        best = t;
        least = d;
      }
    }
    if (best) replaced.add(best.id);
  }
  const mine = edits.flatMap(({ id, origin, tree }) =>
    tree && inside(ring, tree.x, tree.z) ? [{ ...tree, id, origin, measured: false, edited: true }] : [],
  );
  return [...found.filter((t) => !replaced.has(t.id)), ...mine];
}

/** Cambia posición o medidas de un árbol. */
export function change(edits: Edit[], t: SceneTree, to: Partial<TreeSize>): Edit[] {
  const { x, z, radius_m, height_m, color } = { ...t, ...to };
  const next: Edit = { id: t.id, origin: t.origin, tree: { x, z, radius_m, height_m, color } };
  const at = edits.findIndex((e) => e.id === t.id);
  return at < 0 ? [...edits, next] : edits.with(at, next);
}

/** Quita árboles. De uno añadido a mano no queda rastro; de uno detectado, que está quitado. */
export function remove(edits: Edit[], trees: SceneTree[]): Edit[] {
  const gone = new Set(trees.map((t) => t.id));
  const removed = trees.flatMap((t) => (t.origin ? [{ id: t.id, origin: t.origin, tree: null }] : []));
  return [...edits.filter((e) => !gone.has(e.id)), ...removed];
}

const middle = (v: number[]) => v.toSorted((a, b) => a - b)[Math.floor(v.length / 2)];

/** Árbol nuevo: medidas del último que se tocó o las normales de la parcela, y color del más cercano. */
export function newTree(trees: SceneTree[], x: number, z: number, like: TreeSize | null): SceneTree {
  const grown = trees.filter((t) => t.radius_m >= 1.25);
  let color = "#4f5c3b";
  let least = Infinity;
  for (const t of grown) {
    const d = Math.hypot(t.x - x, t.z - z);
    if (d < least) {
      least = d;
      color = t.color;
    }
  }
  return {
    id: crypto.randomUUID?.() ?? `n${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
    origin: null,
    x,
    z,
    radius_m: like?.radius_m ?? middle(grown.map((t) => t.radius_m)) ?? 2,
    height_m: like?.height_m ?? middle(grown.map((t) => t.height_m)) ?? 3.5,
    color,
    measured: false,
    edited: true,
  };
}

export interface History {
  past: Edit[][];
  edits: Edit[];
  future: Edit[][];
  /** Gesto en curso: arrastrar un árbol o una barra es un solo paso al deshacer. */
  gesture: string | null;
}

export const start = (edits: Edit[]): History => ({ past: [], edits, future: [], gesture: null });

export const commit = (h: History, edits: Edit[], gesture: string | null = null): History => ({
  past: gesture !== null && gesture === h.gesture ? h.past : [...h.past, h.edits],
  edits,
  future: [],
  gesture,
});

export function undo(h: History): History {
  const prev = h.past.at(-1);
  return prev ? { past: h.past.slice(0, -1), edits: prev, future: [h.edits, ...h.future], gesture: null } : h;
}

export function redo(h: History): History {
  const [next, ...future] = h.future;
  return next ? { past: [...h.past, h.edits], edits: next, future, gesture: null } : h;
}
