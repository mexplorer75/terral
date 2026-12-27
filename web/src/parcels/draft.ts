import { type LonLat, localFrame, type SceneXZ } from "../geo/frame";

/** Contorno en construcción. `points` nunca repite el primero al final. */
export interface Shape {
  points: LonLat[];
  closed: boolean;
}

export interface Draft {
  past: Shape[];
  shape: Shape;
  future: Shape[];
}

// Los mismos límites que `backend/src/terral/parcels/geometry.py`, que es quien decide.
const MIN_AREA_M2 = 50;
const MAX_SIDE_M = 1000;

export const startDraft = (ring?: LonLat[]): Draft => ({
  past: [],
  shape: ring ? { points: ring.slice(0, -1), closed: true } : { points: [], closed: false },
  future: [],
});

export const commit = (d: Draft, shape: Shape): Draft => ({
  past: [...d.past, d.shape],
  shape,
  future: [],
});

export function undo(d: Draft): Draft {
  const prev = d.past.at(-1);
  return prev ? { past: d.past.slice(0, -1), shape: prev, future: [d.shape, ...d.future] } : d;
}

export function redo(d: Draft): Draft {
  const [next, ...future] = d.future;
  return next ? { past: [...d.past, d.shape], shape: next, future } : d;
}

export const addPoint = (s: Shape, p: LonLat): Shape => ({ ...s, points: [...s.points, p] });

export const canClose = (s: Shape) => !s.closed && s.points.length >= 3;

export const movePoint = (s: Shape, i: number, p: LonLat): Shape => ({ ...s, points: s.points.with(i, p) });

/** Inserta un vértice en el lado que sale del vértice `side`. */
export const insertPoint = (s: Shape, side: number, p: LonLat): Shape => ({
  ...s,
  points: s.points.toSpliced(side + 1, 0, p),
});

/** Con menos de 3 vértices el contorno se vuelve a abrir. */
export function removePoint(s: Shape, i: number): Shape {
  const points = s.points.toSpliced(i, 1);
  return { points, closed: s.closed && points.length >= 3 };
}

/** Desplaza un vértice en metros: `east` hacia el este y `north` hacia el norte. */
export function nudge(p: LonLat, east: number, north: number): LonLat {
  return localFrame(p).toLonLat([east, -north]);
}

export const midpoints = ({ points, closed }: Shape): LonLat[] =>
  points.slice(0, closed ? undefined : -1).map((a, i) => {
    const b = points[(i + 1) % points.length] as LonLat;
    return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  });

export const toRing = (points: LonLat[]): LonLat[] => [...points, points[0] as LonLat];

function crosses(a: SceneXZ, b: SceneXZ, c: SceneXZ, d: SceneXZ) {
  const side = (p: SceneXZ, q: SceneXZ, r: SceneXZ) =>
    Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
}

export function selfCrosses(p: SceneXZ[]) {
  const at = (i: number) => p[i % p.length] as SceneXZ;
  for (let i = 0; i < p.length; i++) {
    for (let j = i + 2; j < p.length; j++) {
      if (i === 0 && j === p.length - 1) continue;
      if (crosses(at(i), at(i + 1), at(j), at(j + 1))) return true;
    }
  }
  return false;
}

export interface Measure {
  area: number;
  perimeter: number;
  /** Por qué no se puede guardar, o `null` si se puede. */
  problem: string | null;
}

export function measure({ points, closed }: Shape): Measure {
  const [origin] = points;
  if (!origin) return { area: 0, perimeter: 0, problem: "Marca la primera esquina en el mapa." };
  const frame = localFrame(origin);
  const p = points.map((q) => frame.toScene(q));
  let twice = 0;
  let perimeter = 0;
  p.forEach((a, i) => {
    const last = i === p.length - 1;
    const b = p[(i + 1) % p.length] as SceneXZ;
    twice += a[0] * b[1] - b[0] * a[1];
    if (closed || !last) perimeter += Math.hypot(b[0] - a[0], b[1] - a[1]);
  });
  const area = points.length >= 3 ? Math.abs(twice) / 2 : 0;
  const span = (k: 0 | 1) => Math.max(...p.map((q) => q[k])) - Math.min(...p.map((q) => q[k]));

  let problem: string | null = null;
  if (points.length < 3) problem = "Marca al menos tres esquinas.";
  else if (selfCrosses(p)) problem = "Hay lados que se cruzan. Mueve o quita una esquina.";
  else if (Math.max(span(0), span(1)) > MAX_SIDE_M) problem = `La parcela pasa de ${MAX_SIDE_M} m de lado.`;
  else if (area < MIN_AREA_M2) problem = `La parcela tiene menos de ${MIN_AREA_M2} m².`;
  else if (!closed) problem = "Cierra el contorno para poder guardarlo.";
  return { area, perimeter, problem };
}

export const formatDecimal = (v: number, digits = 0) =>
  v.toLocaleString("es-ES", { maximumFractionDigits: digits, useGrouping: "always" });

export const formatArea = (m2: number) =>
  m2 >= 10_000 ? `${formatDecimal(m2 / 10_000, 2)} ha` : `${formatDecimal(m2)} m²`;
export const formatLength = (m: number) =>
  m >= 1000 ? `${formatDecimal(m / 1000, 2)} km` : `${formatDecimal(m)} m`;
