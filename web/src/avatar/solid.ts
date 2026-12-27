import { Vector3 } from "three";

/*
 * Cuerpos orgánicos: piezas redondeadas que se funden entre sí y se convierten en una malla continua. Cada pieza es una
 * función que da la distancia de un punto a su superficie, negativa por dentro.
 */

export type XYZ = readonly [x: number, y: number, z: number];
type Distance = (x: number, y: number, z: number) => number;

/** Elipsoide, con la distancia aproximada. */
export function ball([cx, cy, cz]: XYZ, [rx, ry, rz]: XYZ): Distance {
  return (x, y, z) => {
    const [a, b, c] = [x - cx, y - cy, z - cz];
    const k0 = Math.hypot(a / rx, b / ry, c / rz);
    const k1 = Math.hypot(a / rx ** 2, b / ry ** 2, c / rz ** 2);
    return k1 === 0 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1;
  };
}

/** Miembro de `a` a `b` que cambia de grosor de `ra` a `rb`. `flat` lo aplasta de delante atrás. */
export function limb(a: XYZ, b: XYZ, ra: number, rb: number, flat = 1): Distance {
  const [dx, dy, dz] = [b[0] - a[0], b[1] - a[1], (b[2] - a[2]) / flat];
  const long = dx * dx + dy * dy + dz * dz;
  return (x, y, z) => {
    const [px, py, pz] = [x - a[0], y - a[1], (z - a[2]) / flat];
    const t = Math.max(0, Math.min(1, (px * dx + py * dy + pz * dz) / long));
    return (Math.hypot(px - dx * t, py - dy * t, pz - dz * t) - ra - (rb - ra) * t) * Math.min(1, flat);
  };
}

export interface Part<Skin extends string, Bone extends string> {
  skin: Skin;
  bone: Bone;
  at: Distance;
}

export interface Solid<Skin extends string, Bone extends string> {
  position: Float32Array;
  normal: Float32Array;
  index: Uint32Array;
  /** Pieza más cercana a cada vértice: de ella salen su color y su hueso. */
  owner: Part<Skin, Bone>[];
}

const BLOCK = 8;

/**
 * Malla de la unión de las piezas. Las del mismo material se funden con suavidad; entre materiales queda un borde, como
 * el de una manga sobre el brazo. `cell` es el tamaño de los triángulos.
 */
export function solidify<S extends string, B extends string>(
  parts: Part<S, B>[],
  low: XYZ,
  high: XYZ,
  cell: number,
  blend: number,
): Solid<S, B> {
  const names = [...new Set(parts.map((p) => p.skin))];
  const bySkin = (some: Part<S, B>[]) =>
    names.map((n) => some.filter((p) => p.skin === n)).filter((g) => g.length);
  const measure = (skins: Part<S, B>[][], x: number, y: number, z: number) => {
    let least = Infinity;
    for (const group of skins) {
      let d = Infinity;
      for (const p of group) {
        const e = p.at(x, y, z);
        const h = Math.max(blend - Math.abs(d - e), 0) / blend;
        d = d === Infinity ? e : Math.min(d, e) - (h * h * blend) / 4;
      }
      if (d < least) least = d;
    }
    return least;
  };
  const whole = bySkin(parts);

  const [nx, ny, nz] = [0, 1, 2].map(
    (k) => Math.ceil(((high[k] as number) - (low[k] as number)) / cell / BLOCK) * BLOCK + 1,
  ) as [number, number, number];
  const at = (i: number, j: number, k: number) => (k * ny + j) * nx + i;
  const values = new Float32Array(nx * ny * nz).fill(1);
  const reach = (BLOCK * cell * Math.sqrt(3)) / 2 + blend * 2;
  const blocks: { at: [number, number, number]; skins: Part<S, B>[][] }[] = [];
  const blockOf = new Map<number, Part<S, B>[][]>();
  for (let k = 0; k < nz - 1; k += BLOCK)
    for (let j = 0; j < ny - 1; j += BLOCK)
      for (let i = 0; i < nx - 1; i += BLOCK) {
        const half = BLOCK / 2;
        // Lejos de la superficie no hay nada que medir: así se salta casi todo el volumen.
        const c: XYZ = [low[0] + (i + half) * cell, low[1] + (j + half) * cell, low[2] + (k + half) * cell];
        const d = measure(whole, ...c);
        if (Math.abs(d) > reach) {
          if (d < 0)
            for (let c = 0; c <= BLOCK; c++)
              for (let b = 0; b <= BLOCK; b++)
                for (let a = 0; a <= BLOCK; a++) values[at(i + a, j + b, k + c)] = -1;
        } else {
          // Aquí solo cuentan las piezas cercanas.
          const skins = bySkin(parts.filter((p) => p.at(...c) < d + reach * 2));
          blocks.push({ at: [i, j, k], skins });
          blockOf.set(at(i, j, k), skins);
        }
      }
  for (const {
    at: [i, j, k],
    skins,
  } of blocks)
    for (let c = 0; c <= BLOCK; c++)
      for (let b = 0; b <= BLOCK; b++)
        for (let a = 0; a <= BLOCK; a++)
          values[at(i + a, j + b, k + c)] = measure(
            skins,
            low[0] + (i + a) * cell,
            low[1] + (j + b) * cell,
            low[2] + (k + c) * cell,
          );

  // Un vértice por celda que cruza la superficie, en la media de sus cortes; una cara por arista que la cruza.
  const vertex = new Int32Array(nx * ny * nz).fill(-1);
  const position: number[] = [];
  const index: number[] = [];
  const value = (i: number, j: number, k: number) => values[at(i, j, k)] as number;
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
    if (Math.min(a, b, c, d) < 0) return;
    if (flip) index.push(a, c, b, a, d, c);
    else index.push(a, b, c, a, c, d);
  };
  for (let k = 0; k < nz - 1; k++)
    for (let j = 0; j < ny - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        const sum = [0, 0, 0];
        let n = 0;
        for (let axis = 0; axis < 3; axis++)
          for (let e = 0; e < 4; e++) {
            const p = [0, 0, 0];
            p[(axis + 1) % 3] = e & 1;
            p[(axis + 2) % 3] = e >> 1;
            const q = [...p];
            q[axis] = 1;
            const u = value(i + (p[0] as number), j + (p[1] as number), k + (p[2] as number));
            const v = value(i + (q[0] as number), j + (q[1] as number), k + (q[2] as number));
            if (u < 0 === v < 0) continue;
            n++;
            for (let x = 0; x < 3; x++)
              sum[x] = (sum[x] as number) + (p[x] as number) + (x === axis ? u / (u - v) : 0);
          }
        if (!n) continue;
        vertex[at(i, j, k)] = position.length / 3;
        position.push(
          low[0] + (i + (sum[0] as number) / n) * cell,
          low[1] + (j + (sum[1] as number) / n) * cell,
          low[2] + (k + (sum[2] as number) / n) * cell,
        );
      }
  const v = (i: number, j: number, k: number) => vertex[at(i, j, k)] as number;
  for (let k = 1; k < nz - 1; k++)
    for (let j = 1; j < ny - 1; j++)
      for (let i = 1; i < nx - 1; i++) {
        const inside = value(i, j, k) < 0;
        if (inside !== value(i + 1, j, k) < 0)
          quad(v(i, j - 1, k - 1), v(i, j, k - 1), v(i, j, k), v(i, j - 1, k), !inside);
        if (inside !== value(i, j + 1, k) < 0)
          quad(v(i - 1, j, k - 1), v(i - 1, j, k), v(i, j, k), v(i, j, k - 1), !inside);
        if (inside !== value(i, j, k + 1) < 0)
          quad(v(i - 1, j - 1, k), v(i, j - 1, k), v(i, j, k), v(i - 1, j, k), !inside);
      }

  const normal = new Float32Array(position.length);
  const owner: Part<S, B>[] = [];
  const n = new Vector3();
  const e = cell / 2;
  const start = (v: number, k: 0 | 1 | 2) => Math.floor((v - low[k]) / cell / BLOCK) * BLOCK;
  for (let p = 0; p < position.length; p += 3) {
    const [x, y, z] = [position[p], position[p + 1], position[p + 2]] as [number, number, number];
    const skins = blockOf.get(at(start(x, 0), start(y, 1), start(z, 2))) ?? whole;
    const field: Distance = (a, b, c) => measure(skins, a, b, c);
    n.set(
      field(x + e, y, z) - field(x - e, y, z),
      field(x, y + e, z) - field(x, y - e, z),
      field(x, y, z + e) - field(x, y, z - e),
    )
      .normalize()
      .toArray(normal, p);
    let best = parts[0] as Part<S, B>;
    let least = Infinity;
    for (const part of skins.flat()) {
      const d = part.at(x, y, z);
      if (d < least) {
        least = d;
        best = part;
      }
    }
    owner.push(best);
  }
  return { position: new Float32Array(position), normal, index: new Uint32Array(index), owner };
}
