import { curve } from "../farm/shape";
import type { SceneXZ } from "../geo/frame";
import { type Grid, HeightField } from "./heightField";

/*
 * Bancales: cada línea es el borde de uno. En ella se levanta un muro o un talud; el terreno de arriba queda llano hasta que
 * alcanza la ladera, y el de abajo también. Entre dos líneas seguidas queda un bancal entero.
 *
 * Los triángulos del terreno se cortan por donde cambia la pendiente, así que los muros salen con su forma exacta aunque la
 * rejilla sea de metros.
 */

export interface Terrace {
  points: SceneXZ[];
  edge: "muro" | "talud";
  /** Alto del muro. Sin él, el que haga falta para que quede llano hasta la línea siguiente. */
  height_m: number | null;
}
/** Camino: por donde pasa, el terreno conserva su cuesta y sirve de rampa. */
export interface Lane {
  line: SceneXZ[];
  half: number;
}

interface Vertex {
  x: number;
  y: number;
  z: number;
}
export interface Triangle {
  corners: [Vertex, Vertex, Vertex];
  /** Terreno sin tocar, parte llana, tierra en cuesta o muro de piedra. */
  part: "terreno" | "bancal" | "talud" | "muro";
}

const WALL_M = 0.25; // grueso de un muro, visto desde arriba
const BANK = 1.1; // lo que sube un talud por metro
const SHOULDER = 1; // de un camino a donde el bancal ya es entero
const TINY = 1e-3;

/** Relieve con bancales. Fuera de `cells` es el de siempre. */
export class TerracedField extends HeightField {
  constructor(
    grid: Grid,
    y: Float32Array,
    /** Celdas de la rejilla que se dibujan con otros triángulos. */
    readonly cells: ReadonlyMap<number, Triangle[]>,
  ) {
    super(grid, y);
    for (const all of cells.values())
      for (const t of all)
        for (const v of t.corners) {
          this.lowest = Math.min(this.lowest, v.y);
          this.highest = Math.max(this.highest, v.y);
        }
  }

  override heightAt(x: number, z: number): number {
    const { x0, z0, step, cols, rows } = this.grid;
    const col = Math.min(Math.floor((x - x0) / step), cols - 2);
    const row = Math.min(Math.floor((z - z0) / step), rows - 2);
    for (const { corners } of this.cells.get(row * cols + col) ?? []) {
      const [a, b, c] = corners;
      const all = (b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z);
      if (Math.abs(all) < 1e-9) continue;
      const u = ((b.x - x) * (c.z - z) - (c.x - x) * (b.z - z)) / all;
      const v = ((c.x - x) * (a.z - z) - (a.x - x) * (c.z - z)) / all;
      if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) return u * a.y + v * b.y + (1 - u - v) * c.y;
    }
    return super.heightAt(x, z);
  }
}

const apart = (a: SceneXZ, b: SceneXZ) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const between = (a: Vertex, b: Vertex, t: number): Vertex => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
  z: a.z + (b.z - a.z) * t,
});

/** Parte un triángulo por donde `side` cambia de signo. */
function cut(t: Triangle, side: (v: Vertex) => number, slack: number): Triangle[] {
  const s = t.corners.map(side) as [number, number, number];
  if (Math.min(...s) > -slack || Math.max(...s) < slack) return [t];
  const [front, back]: [Vertex[], Vertex[]] = [[], []];
  t.corners.forEach((a, i) => {
    const b = t.corners[(i + 1) % 3] as Vertex;
    const [p, q] = [s[i] as number, s[(i + 1) % 3] as number];
    if (p > -slack) front.push(a);
    if (p < slack) back.push(a);
    if ((p >= slack && q <= -slack) || (p <= -slack && q >= slack)) {
      const m = between(a, b, p / (p - q));
      front.push(m);
      back.push(m);
    }
  });
  return [front, back].flatMap((ring) =>
    ring
      .slice(2)
      .map((c, i): Triangle => ({ ...t, corners: [ring[0], ring[i + 1], c] as Triangle["corners"] })),
  );
}

/** Parte un triángulo por un segmento, si pasa por dentro. */
function cutAlong(t: Triangle, a: SceneXZ, b: SceneXZ): Triangle[] {
  const long = apart(a, b);
  const [ux, uz] = [(b[0] - a[0]) / long, (b[1] - a[1]) / long];
  const side = (v: Vertex) => (v.x - a[0]) * uz - (v.z - a[1]) * ux;
  const s = t.corners.map(side);
  if (Math.min(...s) > -TINY || Math.max(...s) < TINY) return [t];
  // Tramo de la recta que cae dentro del triángulo.
  let [from, to] = [Infinity, -Infinity];
  t.corners.forEach((p, i) => {
    const q = t.corners[(i + 1) % 3] as Vertex;
    const [d, e] = [s[i] as number, s[(i + 1) % 3] as number];
    if (d * e > 0 || d === e) return;
    const m = between(p, q, d / (d - e));
    const at = (m.x - a[0]) * ux + (m.z - a[1]) * uz;
    from = Math.min(from, at);
    to = Math.max(to, at);
  });
  return Math.min(to, long) - Math.max(from, 0) > TINY ? cut(t, side, TINY) : [t];
}

/** Distancia a una línea. */
export function away(line: SceneXZ[], x: number, z: number) {
  let least = Infinity;
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]] as [SceneXZ, SceneXZ];
    const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
    least = Math.min(least, Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t));
  }
  return least;
}

/** Línea paralela a otra, a `d` metros por su izquierda (o su derecha, si es negativo). */
function parallel(line: SceneXZ[], d: number): SceneXZ[] {
  return line.map((p, i) => {
    const [a, b] = [line[Math.max(0, i - 1)], line[Math.min(line.length - 1, i + 1)]] as [SceneXZ, SceneXZ];
    const long = apart(a, b) || 1;
    return [p[0] - ((b[1] - a[1]) / long) * d, p[1] + ((b[0] - a[0]) / long) * d];
  });
}

const PITCH = 1; // metros entre dos puntos de una línea
const REACH = 60; // hasta donde se busca la línea siguiente
const ALONE = 1; // lo que rellena y lo que excava un muro sin vecinos
const MOST = 3; // lo mismo, como mucho, entre dos líneas

/** Un punto de una línea: lo que mide el terreno a cada lado del muro y hasta dónde llega lo llano. */
interface Post {
  x: number;
  z: number;
  /** Hacia arriba de la ladera. */
  up: SceneXZ;
  high: number;
  low: number;
  /** Metros llanos por arriba y por abajo. */
  above: number;
  below: number;
  /** Medio grueso del muro o del talud, visto desde arriba. */
  half: number;
}

/** Puntos repartidos por la línea, con las esquinas algo suavizadas. */
function spread(points: SceneXZ[]): SceneXZ[] {
  const clean = points.filter((p, i) => i === 0 || apart(p, points[i - 1] as SceneXZ) > 0.05);
  return clean.length < 2 ? [] : curve(clean, PITCH);
}

/** A qué distancia una línea recta corta a otra, o `null`. */
function crossing(from: SceneXZ, way: SceneXZ, line: SceneXZ[]) {
  let least: number | null = null;
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]] as [SceneXZ, SceneXZ];
    const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
    const area = way[0] * dz - way[1] * dx;
    if (Math.abs(area) < 1e-9) continue;
    const [ex, ez] = [a[0] - from[0], a[1] - from[1]];
    const d = (ex * dz - ez * dx) / area;
    const t = (ex * way[1] - ez * way[0]) / area;
    if (d > 1.5 && d < REACH && t >= 0 && t <= 1 && (least === null || d < least)) least = d;
  }
  return least;
}

/** Media de cada valor con los de alrededor, para que el muro no dé escalones. */
const calm = (v: number[], by: number) =>
  v.map((_, i) => {
    const some = v.slice(Math.max(0, i - by), i + by + 1);
    return some.reduce((a, b) => a + b, 0) / some.length;
  });

/** Estudia la ladera a los dos lados de una línea. */
function study(base: HeightField, line: SceneXZ[], others: SceneXZ[][], t: Terrace): Post[] | null {
  const height = (x: number, z: number) => base.heightAt(...base.clamp(x, z));
  const ways = line.map((_, i): SceneXZ => {
    const [a, b] = [line[Math.max(0, i - 2)], line[Math.min(line.length - 1, i + 2)]] as [SceneXZ, SceneXZ];
    const d = apart(a, b) || 1;
    return [(b[1] - a[1]) / d, -(b[0] - a[0]) / d];
  });
  // Qué lado es el de arriba se decide para toda la línea.
  let lean = 0;
  line.forEach(([x, z], i) => {
    const [nx, nz] = ways[i] as SceneXZ;
    const rise = height(x + nx * 3, z + nz * 3) - height(x - nx * 3, z - nz * 3);
    if (!Number.isNaN(rise)) lean += rise;
  });
  const side = lean < 0 ? -1 : 1;
  const ups = ways.map(([x, z]): SceneXZ => [x * side, z * side]);
  const ground = line.map(([x, z]) => height(x, z));
  if (ground.some(Number.isNaN)) return null;

  /** Desnivel a repartir con la línea siguiente por un lado (1, arriba; -1, abajo). */
  const share = (dir: 1 | -1) =>
    line.map((p, i) => {
      const way = (ups[i] as SceneXZ).map((v) => v * dir) as SceneXZ;
      let d: number | null = null;
      for (const o of others) {
        const at = crossing(p, way, o);
        if (at !== null && (d === null || at < d)) d = at;
      }
      const wanted = t.height_m === null ? null : t.height_m / 2;
      if (d === null) return wanted ?? ALONE;
      const gap = (height(p[0] + way[0] * d, p[1] + way[1] * d) - (ground[i] as number)) * dir;
      const half = Number.isNaN(gap) ? ALONE : Math.max(0, gap / 2);
      return Math.min(half, wanted ?? MOST);
    });
  const [fill, dig] = [calm(share(1), 3), calm(share(-1), 3)];
  const long = PITCH * (line.length - 1);
  const fade = Math.min(4, long / 4);

  return line.map(([x, z], i) => {
    const up = ups[i] as SceneXZ;
    const y = ground[i] as number;
    // En las puntas el muro se va quedando en nada.
    const k = Math.min(1, (Math.min(i, line.length - 1 - i) * PITCH) / fade);
    /** Anda por la ladera hasta que alcanza la altura buscada. Si no la alcanza, se queda con la que haya. */
    const walk = (dir: 1 | -1, wanted: number): [level: number, far: number] => {
      let [best, far] = [0, 0];
      for (let d = 0.5; d <= REACH; d += 0.5) {
        const rise = (height(x + up[0] * d * dir, z + up[1] * d * dir) - y) * dir;
        if (Number.isNaN(rise) || rise < best - 0.3) break; // se acaba el terreno o la ladera da la vuelta
        if (rise > best) [best, far] = [rise, d];
        if (rise >= wanted) return [y + wanted * dir, d];
      }
      return [y + best * dir, far];
    };
    const [high, above] = walk(1, (fill[i] as number) * k);
    const [low, below] = walk(-1, (dig[i] as number) * k);
    const half = t.edge === "muro" ? WALL_M / 2 : Math.max(WALL_M, (high - low) / BANK) / 2;
    return { x, z, up, high, low, above, below, half };
  });
}

/** Aplica los bancales al relieve. */
export function terraced(base: HeightField, terraces: Terrace[], lanes: Lane[]): HeightField {
  const { x0, z0, step, cols, rows } = base.grid;
  // Sin llegar al borde del terreno: ahí están las paredes del bloque.
  const lines = terraces.map((t) =>
    spread(
      t.points.map(([x, z]) => [
        Math.max(x0 + step, Math.min(base.east - step, x)),
        Math.max(z0 + step, Math.min(base.south - step, z)),
      ]),
    ),
  );
  const walls = terraces.flatMap((t, i) => {
    const line = lines[i] as SceneXZ[];
    if (line.length < 3) return [];
    const posts = study(
      base,
      line,
      // Para buscarlas basta un punto cada cuatro.
      lines.filter((_, k) => k !== i).map((l) => l.filter((_, k) => k % 4 === 0 || k === l.length - 1)),
      t,
    );
    if (!posts) return [];
    const reach = Math.max(...posts.map((p) => Math.max(p.above, p.below, p.half))) + 3;
    const [xs, zs] = [line.map((p) => p[0]), line.map((p) => p[1])];
    return {
      edge: t.edge,
      line,
      posts,
      xs: [Math.min(...xs) - reach, Math.max(...xs) + reach],
      zs: [Math.min(...zs) - reach, Math.max(...zs) + reach],
    };
  });
  if (!walls.length) return base;
  /** Una línea y sus tramos que pueden ser los más próximos a una celda. Mirarlos todos sería lento. */
  type Near = { wall: (typeof walls)[number]; parts: number[] };
  const around = (x: number, z: number): Near[] =>
    walls.flatMap((wall) => {
      const { xs, zs, posts } = wall;
      if (x > (xs[1] as number) || x + step < (xs[0] as number)) return [];
      if (z > (zs[1] as number) || z + step < (zs[0] as number)) return [];
      const far = posts.map((p) => Math.hypot(p.x - x - step / 2, p.z - z - step / 2));
      const most = Math.min(...far) + 1.5 * step + 2 * PITCH;
      const parts = far.flatMap((d, i) => (i > 0 && Math.min(d, far[i - 1] as number) <= most ? [i] : []));
      return { wall, parts };
    });

  /** Punto de la línea más próximo: a cuántos metros está, con signo (arriba, positivo), y qué manda ahí. */
  const nearest = ({ wall: { line, posts }, parts }: Near, x: number, z: number) => {
    let [least, k, along] = [Infinity, 1, 0];
    for (const i of parts) {
      const [a, b] = [line[i - 1], line[i]] as [SceneXZ, SceneXZ];
      const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
      const at = ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1);
      const t = Math.max(0, Math.min(1, at));
      const d = Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
      if (d < least) [least, k, along] = [d, i, at];
    }
    // Más allá de las puntas no hace nada.
    if ((k === 1 && along < 0) || (k === line.length - 1 && along > 1)) return null;
    const t = Math.max(0, Math.min(1, along));
    const [p, q] = [posts[k - 1], posts[k]] as [Post, Post];
    const mix = (of: "high" | "low" | "above" | "below" | "half") => p[of] + (q[of] - p[of]) * t;
    const up = (x - p.x) * p.up[0] + (z - p.z) * p.up[1] >= 0;
    const [high, low] = [mix("high"), mix("low")];
    return { d: up ? least : -least, high, low, above: mix("above"), below: mix("below"), half: mix("half") };
  };

  type Spot = ReturnType<typeof nearest>;

  /** Altura nueva de un punto y qué se ve ahí. */
  const settle = (y: number, near: Near[], at: (k: number) => Spot) => {
    let [floor, roof] = [-Infinity, Infinity];
    let wall: { y: number; edge: Terrace["edge"] } | null = null;
    for (const [k, w] of near.entries()) {
      const n = at(k);
      if (!n) continue;
      if (Math.abs(n.d) < n.half) {
        const t = (n.d / n.half + 1) / 2;
        const [low, high] = [Math.min(y, n.low), Math.max(y, n.high)];
        wall = { y: low + (high - low) * t, edge: w.wall.edge };
      } else if (n.d > 0) floor = Math.max(floor, n.high - Math.max(0, n.d - n.above));
      // Si la ladera da la vuelta antes de llegar a esa altura, lo llano baja (o sube) hasta encontrarla.
      else roof = Math.min(roof, n.low + Math.max(0, -n.d - n.below));
    }
    return wall?.y ?? Math.min(roof, Math.max(y, floor));
  };

  const cells = new Map<number, Triangle[]>();
  const cell = (row: number, col: number) => {
    const key = row * cols + col;
    let all = cells.get(key);
    if (!all) {
      const v = (r: number, c: number): Vertex => ({ x: x0 + c * step, y: base.at(r, c), z: z0 + r * step });
      const [nw, ne, sw, se] = [v(row, col), v(row, col + 1), v(row + 1, col), v(row + 1, col + 1)];
      all = [
        { corners: [nw, sw, ne], part: "terreno" },
        { corners: [ne, sw, se], part: "terreno" },
      ];
      cells.set(key, all);
    }
    return all;
  };
  /** Rehace las celdas que toca un rectángulo. */
  const each = (xs: number[], zs: number[], to: (t: Triangle) => Triangle[]) => {
    const index = (v: number, from: number, most: number) =>
      Math.max(1, Math.min(most - 1, Math.floor((v - from) / step)));
    for (let r = index(Math.min(...zs), z0, rows - 2); r <= index(Math.max(...zs), z0, rows - 2); r++)
      for (let c = index(Math.min(...xs), x0, cols - 2); c <= index(Math.max(...xs), x0, cols - 2); c++)
        cells.set(r * cols + c, cell(r, c).flatMap(to));
  };
  const slice = (line: SceneXZ[]) => {
    for (let i = 1; i < line.length; i++) {
      const [p, q] = [line[i - 1], line[i]] as [SceneXZ, SceneXZ];
      if (apart(p, q) > TINY) each([p[0], q[0]], [p[1], q[1]], (t) => cutAlong(t, p, q));
    }
  };

  const crossed = lanes.filter(({ line, half }) =>
    walls.some(
      ({ xs, zs }) =>
        Math.max(...line.map((p) => p[0])) + half > (xs[0] as number) &&
        Math.min(...line.map((p) => p[0])) - half < (xs[1] as number) &&
        Math.max(...line.map((p) => p[1])) + half > (zs[0] as number) &&
        Math.min(...line.map((p) => p[1])) - half < (zs[1] as number),
    ),
  );
  /** De 0 en un camino a 1 donde ya no influye. */
  const free = (x: number, z: number) => {
    let d = Infinity;
    for (const { line, half } of crossed) d = Math.min(d, away(line, x, z) - half);
    return Math.max(0, Math.min(1, d / SHOULDER));
  };

  for (const { posts } of walls)
    for (const s of [-1, 1])
      slice(posts.map((p): SceneXZ => [p.x + p.up[0] * p.half * s, p.z + p.up[1] * p.half * s]));
  for (const { line, half } of crossed)
    for (const d of [half, half + SHOULDER]) for (const s of [-1, 1]) slice(parallel(line, s * d));

  const middle = ({ corners: [a, b, c] }: Triangle) =>
    [(a.x + b.x + c.x) / 3, (a.y + b.y + c.y) / 3, (a.z + b.z + c.z) / 3] as const;
  // Cada celda se hace una sola vez, aunque la alcancen varias líneas.
  const done = new Set<number>();
  for (const w of walls)
    for (let r = 1; r < rows - 2; r++)
      for (let c = 1; c < cols - 2; c++) {
        const key = r * cols + c;
        const [x, z] = [x0 + c * step, z0 + r * step];
        if (done.has(key) || x > (w.xs[1] as number) || x + step < (w.xs[0] as number)) continue;
        if (z > (w.zs[1] as number) || z + step < (w.zs[0] as number)) continue;
        done.add(key);
        const near = around(x, z);
        // Cada punto se consulta varias veces.
        const known = new Map<Vertex, Spot[]>();
        const spot = (v: Vertex, k: number): Spot => {
          let all = known.get(v);
          if (!all) {
            all = near.map((n) => nearest(n, v.x, v.z));
            known.set(v, all);
          }
          return all[k] as Spot;
        };
        const target = (v: Vertex) => settle(v.y, near, (k) => spot(v, k));
        const made = cell(r, c).flatMap((whole) => {
          if (whole.corners.some((v) => Number.isNaN(v.y))) return [whole];
          // Por donde lo llano se encuentra con la ladera.
          let pieces = [whole];
          for (const k of near.keys())
            for (const level of ["high", "low"] as const) {
              const side = (v: Vertex) => v.y - (spot(v, k)?.[level] ?? v.y);
              pieces = pieces.flatMap((p) => cut(p, side, 1e-3));
            }
          return pieces.map((p): Triangle => {
            const m = middle(p);
            const change = Math.max(...p.corners.map((v) => Math.abs(target(v) - v.y)));
            if (change < 1e-3 || free(m[0], m[2]) === 0) return p;
            const corners = p.corners.map((v) => ({
              ...v,
              y: v.y + (target(v) - v.y) * free(v.x, v.z),
            })) as Triangle["corners"];
            const inside = near.find((n) => {
              const at = nearest(n, m[0], m[2]);
              return at !== null && Math.abs(at.d) < at.half + 0.01;
            });
            const edge = inside?.wall.edge;
            return {
              corners,
              part: edge && slopeOf(corners) > (edge === "muro" ? 1.2 : 0.55) ? edge : "bancal",
            };
          });
        });
        cells.set(key, made);
      }
  // También las de al lado, que comparten bordes con las cortadas.
  for (const key of [...cells.keys()]) {
    const [r, c] = [Math.floor(key / cols), key % cols];
    for (const [i, j] of [
      [r - 1, c],
      [r + 1, c],
      [r, c - 1],
      [r, c + 1],
    ] as const)
      if (i >= 0 && j >= 0 && i < rows - 1 && j < cols - 1) cell(i, j);
  }
  for (const [key, all] of cells)
    cells.set(
      key,
      all.filter((t) => !t.corners.some((v) => Number.isNaN(v.y))),
    );
  sew(cells);
  return new TerracedField(base.grid, base.y, cells);
}

/** Lo que sube por metro. */
function slopeOf([a, b, c]: Triangle["corners"]) {
  const [ux, uy, uz, vx, vy, vz] = [b.x - a.x, b.y - a.y, b.z - a.z, c.x - a.x, c.y - a.y, c.z - a.z];
  const [nx, ny, nz] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
  return Math.hypot(nx, nz) / Math.max(Math.abs(ny), 1e-9);
}

/** Une los triángulos vecinos que no comparten todos sus puntos: si no, se verían rendijas. */
function sew(cells: Map<number, Triangle[]>) {
  const SIDE = 1.25;
  // Las claves son números, que se buscan mucho más deprisa que los textos.
  const key = (i: number, j: number) => i * 2 ** 26 + j;
  const known = new Map<number, Vertex>();
  const buckets = new Map<number, Vertex[]>();
  const one = (v: Vertex) => {
    const [i, j] = [Math.round(v.x * 500), Math.round(v.z * 500)];
    const id = key(i, j);
    let same = known.get(id);
    // Dos puntos a un milímetro pueden caer en casillas distintas.
    for (let k = 0; !same && k < 9; k++) same = known.get(key(i - 1 + (k % 3), j - 1 + Math.floor(k / 3)));
    if (!same) {
      same = v;
      known.set(id, v);
      const b = key(Math.floor(v.x / SIDE), Math.floor(v.z / SIDE));
      const list = buckets.get(b);
      if (list) list.push(v);
      else buckets.set(b, [v]);
    }
    return same;
  };
  for (const all of cells.values())
    for (const t of all) t.corners = t.corners.map(one) as Triangle["corners"];

  /** Puntos de otros triángulos sobre un lado, en orden. */
  const on = (a: Vertex, b: Vertex) => {
    const [dx, dz] = [b.x - a.x, b.z - a.z];
    const long = Math.hypot(dx, dz);
    if (long < 4 * TINY) return [];
    const found: { at: number; v: Vertex }[] = [];
    const span = (p: number, q: number) =>
      [Math.floor((Math.min(p, q) - TINY) / SIDE), Math.floor((Math.max(p, q) + TINY) / SIDE)] as const;
    const [west, east] = span(a.x, b.x);
    const [north, south] = span(a.z, b.z);
    for (let i = west; i <= east; i++)
      for (let j = north; j <= south; j++)
        for (const v of buckets.get(key(i, j)) ?? []) {
          const off = Math.abs((v.x - a.x) * dz - (v.z - a.z) * dx);
          if (off >= 2 * TINY * long || v === a || v === b) continue;
          const at = ((v.x - a.x) * dx + (v.z - a.z) * dz) / long;
          if (at > TINY && at < long - TINY) found.push({ at, v });
        }
    return found.length > 1 ? found.sort((p, q) => p.at - q.at).map((p) => p.v) : found.map((p) => p.v);
  };
  for (const [id, all] of cells)
    cells.set(
      id,
      all.flatMap((t) => {
        const [a, b, c] = t.corners;
        if (a === b || b === c || a === c) return [];
        const ring = [a, ...on(a, b), b, ...on(b, c), c, ...on(c, a)];
        if (ring.length === 3) return [t];
        const m = between(between(a, b, 0.5), c, 1 / 3);
        return ring.map(
          (p, i): Triangle => ({ ...t, corners: [p, ring[(i + 1) % ring.length] as Vertex, m] }),
        );
      }),
    );
}
