import { CatmullRomCurve3, Vector3 } from "three";
import type { SceneXZ } from "../geo/frame";
import { areaOf } from "./items";

const apart = (a: SceneXZ, b: SceneXZ) => Math.hypot(b[0] - a[0], b[1] - a[1]);

/** Curva que pasa por los puntos, con uno cada `step` metros como mucho. */
export function curve(points: SceneXZ[], step: number): SceneXZ[] {
  const clean = points.filter((p, i) => i === 0 || apart(p, points[i - 1] as SceneXZ) > 0.05);
  if (clean.length < 2) return [];
  // «Centripetal» no hace bucles aunque dos puntos estén muy juntos.
  const c = new CatmullRomCurve3(
    clean.map(([x, z]) => new Vector3(x, 0, z)),
    false,
    "centripetal",
  );
  c.arcLengthDivisions = Math.max(200, clean.length * 20);
  return c.getSpacedPoints(Math.max(1, Math.ceil(c.getLength() / step))).map((v) => [v.x, v.z]);
}

/** Puntos sobre los lados rectos, uno cada `step` metros como mucho. Conserva las esquinas. */
export function along(points: SceneXZ[], step: number): SceneXZ[] {
  const out: SceneXZ[] = points.slice(0, 1);
  points.slice(1).forEach((b, i) => {
    const a = points[i] as SceneXZ;
    const n = Math.max(1, Math.ceil(apart(a, b) / step));
    for (let k = 1; k <= n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  });
  return out;
}

/** Quita de un contorno los puntos pegados al anterior: de ellos no sale ninguna dirección. */
const distinct = (ring: SceneXZ[]) => ring.filter((p, i) => apart(p, ring.at(i - 1) as SceneXZ) > 0.05);

/**
 * Contorno sin picos, siempre en el mismo sentido (área positiva). Las esquinas cerradas se redondean con `radius`; las
 * abiertas se vuelven curva entera, y así ocho puntos alrededor de una balsa redonda dan un círculo.
 */
export function roundRing(points: SceneXZ[], radius: number): SceneXZ[] {
  const clean = distinct(points);
  const ring = areaOf(clean) < 0 ? clean.toReversed() : clean;
  const round = ring.flatMap((p, i): SceneXZ[] => {
    const before = ring.at(i - 1) as SceneXZ;
    const after = ring[(i + 1) % ring.length] as SceneXZ;
    const [a, b] = [apart(before, p), apart(p, after)];
    const cos = ((p[0] - before[0]) * (after[0] - p[0]) + (p[1] - before[1]) * (after[1] - p[1])) / (a * b);
    const open = cos > Math.cos((50 * Math.PI) / 180);
    const cut = (side: number) => (open ? 0.5 : Math.min(0.4, radius / side));
    const [s, t] = [cut(a), cut(b)];
    return Array.from({ length: 7 }, (_, k): SceneXZ => {
      const u = k / 6;
      const [w0, w1, w2] = [(1 - u) ** 2, 2 * u * (1 - u), u ** 2];
      const at = (axis: 0 | 1) =>
        w0 * (p[axis] + (before[axis] - p[axis]) * s) +
        w1 * p[axis] +
        w2 * (p[axis] + (after[axis] - p[axis]) * t);
      return [at(0), at(1)];
    });
  });
  return distinct(round); // dos curvas seguidas comparten el punto donde se juntan
}

/** Hacia dónde es «afuera» en cada punto de un contorno de área positiva. Mide algo más de 1 en las esquinas. */
export function outward(ring: SceneXZ[]): SceneXZ[] {
  const normal = (a: SceneXZ, b: SceneXZ): SceneXZ => {
    const d = apart(a, b) || 1;
    return [(b[1] - a[1]) / d, -(b[0] - a[0]) / d];
  };
  return ring.map((p, i) => {
    const m = normal(ring.at(i - 1) as SceneXZ, p);
    const n = normal(p, ring[(i + 1) % ring.length] as SceneXZ);
    const [x, z] = [m[0] + n[0], m[1] + n[1]];
    const k = 2 / Math.max(x * x + z * z, 1);
    return [x * k, z * k];
  });
}
