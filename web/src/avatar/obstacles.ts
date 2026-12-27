import type { Item, Pond } from "../farm/api";
import { basin } from "../farm/build";
import { curve } from "../farm/shape";
import type { SceneXZ } from "../geo/frame";
import type { HeightField } from "../scene/heightField";
import { inside, type SceneTree } from "../trees/edits";

const CELL = 8; // metros de la rejilla con la que se busca lo cercano
const TRUNK = 0.12; // radio del tronco respecto al de la copa, como se dibuja
const ROAD_LIFT = 0.05; // lo que el camino va por encima del suelo
export const GIRTH = 0.3; // radio de una persona

interface Box {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

interface Solid extends Box {
  /** Saca un círculo de dentro, por el lado más corto. `null` si no lo toca. */
  push: (x: number, z: number, r: number) => SceneXZ | null;
  /** Altura a la que hay que ir para pasar por encima, o `null` si no está debajo. */
  over?: (x: number, z: number) => number | null;
  /** Altura hasta la que tapa la vista en un punto, o `null` si no lo ocupa. */
  top?: (x: number, z: number) => number | null;
}

/** Rejilla para dar solo con lo que hay cerca de un punto. */
function index<T extends Box>(all: T[], margin: number) {
  const cells = new Map<string, T[]>();
  const of = (v: number) => Math.floor(v / CELL);
  for (const o of all)
    for (let i = of(o.x0 - margin); i <= of(o.x1 + margin); i++)
      for (let j = of(o.z0 - margin); j <= of(o.z1 + margin); j++) {
        const key = `${i},${j}`;
        const cell = cells.get(key);
        if (cell) cell.push(o);
        else cells.set(key, [o]);
      }
  const none: T[] = [];
  return (x: number, z: number) => cells.get(`${of(x)},${of(z)}`) ?? none;
}

const boxOf = (p: SceneXZ[]): Box => ({
  x0: Math.min(...p.map((q) => q[0])),
  x1: Math.max(...p.map((q) => q[0])),
  z0: Math.min(...p.map((q) => q[1])),
  z1: Math.max(...p.map((q) => q[1])),
});

/** Punto de un tramo más próximo a otro. */
function nearest([ax, az]: SceneXZ, [bx, bz]: SceneXZ, x: number, z: number): SceneXZ {
  const [dx, dz] = [bx - ax, bz - az];
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
  return [ax + dx * t, az + dz * t];
}

/** Aleja un punto de otro hasta que queden a `r`. */
function away([cx, cz]: SceneXZ, x: number, z: number, r: number): SceneXZ | null {
  const d = Math.hypot(x - cx, z - cz);
  if (d >= r) return null;
  return d < 1e-6 ? [cx + r, cz] : [cx + ((x - cx) / d) * r, cz + ((z - cz) / d) * r];
}

const post = (x: number, z: number, radius: number): Solid => ({
  x0: x - radius,
  x1: x + radius,
  z0: z - radius,
  z1: z + radius,
  push: (px, pz, r) => away([x, z], px, pz, radius + r),
});

const wall = (a: SceneXZ, b: SceneXZ, over: Solid["over"]): Solid => ({
  ...boxOf([a, b]),
  over,
  push: (x, z, r) => away(nearest(a, b, x, z), x, z, r),
});

/** Contorno macizo. */
function block(ring: SceneXZ[], top: number): Solid {
  const push: Solid["push"] = (x, z, r) => {
    let edge: SceneXZ = [x, z];
    let least = Infinity;
    ring.forEach((a, i) => {
      const p = nearest(a, ring[(i + 1) % ring.length] as SceneXZ, x, z);
      const d = Math.hypot(p[0] - x, p[1] - z);
      if (d < least) {
        least = d;
        edge = p;
      }
    });
    if (!inside(ring, x, z)) return away(edge, x, z, r);
    const d = least || 1;
    return [edge[0] + ((edge[0] - x) / d) * r, edge[1] + ((edge[1] - z) / d) * r];
  };
  const cover = (x: number, z: number) => (inside(ring, x, z) ? top : null);
  return { ...boxOf(ring), push, top: cover, over: cover };
}

/** Pie de una balsa: hasta donde llega su talud o su muro. */
function pondFoot(p: Pond, ground: (x: number, z: number) => number) {
  const { ring, out, reach, rim } = basin(p, ground);
  const foot = ring.map((q, i): SceneXZ => {
    const [nx, nz] = out[i] as SceneXZ;
    const d = reach[i] as number;
    return [q[0] + nx * d, q[1] + nz * d];
  });
  return { foot, rim };
}

export interface Place {
  /** Altura por la que se pisa, con los caminos. `NaN` si no hay suelo. */
  floor: (x: number, z: number) => number;
  /** A dónde se llega queriendo ir a un punto: lo que estorba se rodea resbalando. `null` si no se cabe. */
  settle: (x: number, z: number, r?: number) => SceneXZ | null;
  /** Altura de lo más alto que hay en un punto: suelo, copa, tejado… `NaN` si no hay suelo. */
  over: (x: number, z: number) => number;
  /** Hay algo macizo entre la vista y ese punto. */
  blocks: (x: number, y: number, z: number) => boolean;
}

/** Lo que se pisa y lo que estorba al ir por la finca: troncos, casetas, balsas y vallas. */
export function placeOf(field: HeightField, trees: SceneTree[], items: Item[]): Place {
  const ground = (x: number, z: number) => {
    const y = field.heightAt(...field.clamp(x, z));
    return Number.isNaN(y) ? field.lowest : y;
  };
  const solids: Solid[] = trees.map((t) => post(t.x, t.z, Math.max(0.1, t.radius_m * TRUNK)));
  const paths: (Box & { a: SceneXZ; b: SceneXZ; half: number })[] = [];
  for (const i of items) {
    if (i.kind === "camino") {
      const line = curve(i.points, 2);
      line.slice(1).forEach((b, k) => {
        const a = line[k] as SceneXZ;
        paths.push({ ...boxOf([a, b]), a, b, half: i.width_m / 2 });
      });
    } else if (i.kind === "valla") {
      const line = i.closed ? [...i.points, i.points[0] as SceneXZ] : i.points;
      line.slice(1).forEach((b, k) => {
        const a = line[k] as SceneXZ;
        solids.push(
          wall(a, b, (x, z) => {
            const [px, pz] = nearest(a, b, x, z);
            return Math.hypot(px - x, pz - z) < 0.6 ? ground(px, pz) + i.height_m : null;
          }),
        );
      });
    } else if (i.kind === "balsa") {
      const { foot, rim } = pondFoot(i, ground);
      solids.push(block(foot, rim));
    } else if (i.kind === "caseta") {
      const a = (i.angle_deg * Math.PI) / 180;
      const corners = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ].map(([u, v]): SceneXZ => {
        const [x, z] = [((u as number) * i.width_m) / 2, ((v as number) * i.length_m) / 2];
        return [i.x + x * Math.cos(a) + z * Math.sin(a), i.z - x * Math.sin(a) + z * Math.cos(a)];
      });
      const base = Math.max(...corners.map((c) => ground(...c)));
      solids.push(block(corners, base + i.height_m + 0.8)); // con el tejado
    }
  }
  const crowns = index(
    trees.map((t) => {
      const [y, r] = [ground(t.x, t.z), t.radius_m];
      return {
        x0: t.x - r,
        x1: t.x + r,
        z0: t.z - r,
        z1: t.z + r,
        top: (x: number, z: number) =>
          Math.hypot(x - t.x, z - t.z) < r ? y + t.height_m : Number.NEGATIVE_INFINITY,
      };
    }),
    0,
  );
  const near = index(solids, 1);
  const onPath = index(
    paths.map((p) => ({ ...p, x0: p.x0 - p.half, x1: p.x1 + p.half, z0: p.z0 - p.half, z1: p.z1 + p.half })),
    0,
  );

  const floor = (x: number, z: number) => {
    const y = field.heightAt(x, z);
    const road = onPath(x, z).some(({ a, b, half }) => {
      const [px, pz] = nearest(a, b, x, z);
      return Math.hypot(px - x, pz - z) <= half;
    });
    return road ? y + ROAD_LIFT : y;
  };
  return {
    floor,
    settle(x, z, r = GIRTH) {
      let at: SceneXZ = [x, z];
      // Salir de un estorbo puede meter en otro: se repite, y si no hay hueco no se pasa.
      for (let turn = 0; turn < 8; turn++) {
        let free = true;
        for (const s of near(...at)) {
          const to = s.push(...at, r);
          if (!to) continue;
          if (Math.hypot(to[0] - at[0], to[1] - at[1]) > 1e-4) free = false;
          at = to;
        }
        if (free) return Number.isNaN(floor(...at)) ? null : at;
      }
      return null;
    },
    over: (x, z) =>
      Math.max(
        floor(x, z),
        ...crowns(x, z).map((c) => c.top(x, z)),
        ...near(x, z).map((s) => s.over?.(x, z) ?? Number.NEGATIVE_INFINITY),
      ),
    blocks: (x, y, z) =>
      !(y > ground(x, z) + 0.2) || near(x, z).some((s) => y < (s.top?.(x, z) ?? -Infinity)),
  };
}

/** Sitio libre dentro de la linde, el más próximo a uno dado. */
export function startNear(place: Place, ring: SceneXZ[], [x, z]: SceneXZ): SceneXZ | null {
  // Espiral que se abre: los puntos quedan repartidos por igual.
  for (let i = 0; i < 40_000; i++) {
    const [d, a] = [1.5 * Math.sqrt(i), i * 2.399963];
    const at: SceneXZ = [x + d * Math.cos(a), z + d * Math.sin(a)];
    if (!inside(ring, ...at)) continue;
    const free = place.settle(...at, GIRTH + 0.3);
    if (free && Math.hypot(free[0] - at[0], free[1] - at[1]) < 1e-3) return at;
  }
  return null;
}
