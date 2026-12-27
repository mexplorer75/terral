import { expect, test } from "vitest";
import type { Item } from "../farm/api";
import { reliefKey, terraceAt, withRelief } from "../farm/relief";
import type { SceneXZ } from "../geo/frame";
import { surface, terraces } from "./geometry";
import { HeightField } from "./heightField";
import { type Terrace, TerracedField, terraced } from "./terraces";

// Ladera que baja un 40 % hacia el sur, con ondas.
const N = 41;
const grid = { x0: -50, z0: -50, step: 2.5, cols: N, rows: N };
const make = (y: (x: number, z: number) => number) =>
  new HeightField(
    grid,
    Float32Array.from({ length: N * N }, (_, i) => y((i % N) * 2.5 - 50, Math.floor(i / N) * 2.5 - 50)),
  );
const hill = make((x, z) => 200 - z * 0.4 + Math.sin(x / 9) * 1.5);
const across = (z: number): SceneXZ[] => [
  [-30, z],
  [0, z + 0.7],
  [30, z],
];
const wall = (z: number, to: Partial<Terrace> = {}): Terrace => ({
  points: across(z),
  edge: "muro",
  height_m: null,
  ...to,
});

test("una línea levanta un muro, con el terreno llano arriba y abajo", () => {
  for (const points of [across(0), across(0).toReversed()]) {
    const f = terraced(hill, [wall(0, { points, height_m: 2 })], []);
    // Arriba es el norte. Un metro de más y un metro de menos, y llano hasta tocar la ladera.
    const [top, foot] = [f.heightAt(0, -0.5), f.heightAt(0, 2)];
    expect(top - foot).toBeCloseTo(2, 1);
    expect(f.heightAt(0, -1.2)).toBeCloseTo(top, 2);
    expect(f.heightAt(0, 2.5)).toBeCloseTo(foot, 2);
    for (const [x, z] of [
      [0, -8],
      [0, 9],
      [-45, 0],
      [42, 0],
    ] as const)
      expect(f.heightAt(x, z)).toBeCloseTo(hill.heightAt(x, z), 4);
  }
});

test("entre dos líneas queda un bancal llano, y cada muro cubre lo que falta", () => {
  for (const edge of ["muro", "talud"] as const) {
    const f = terraced(
      hill,
      [-12, 0, 12].map((z) => wall(z, { edge })),
      [],
    );
    const [upper, lower] = [f.heightAt(3, -6), f.heightAt(3, 6)];
    // Cada 12 m la ladera baja 4,8.
    expect(upper - lower).toBeCloseTo(4.8, 1);
    for (const z of [-9, -7, -4]) expect(Math.abs(f.heightAt(3, z) - upper)).toBeLessThan(0.1);
    for (const z of [4, 7, 9]) expect(Math.abs(f.heightAt(3, z) - lower)).toBeLessThan(0.1);
  }
});

test("con el alto a mano, el muro no pasa de él ni de lo que cabe", () => {
  const two = (height_m: number) => terraced(hill, [wall(-6, { height_m }), wall(6, { height_m })], []);
  const low = two(1);
  expect(low.heightAt(0, 5.5) - low.heightAt(0, 7.5)).toBeCloseTo(1, 1);
  expect(low.heightAt(0, 0)).toBeCloseTo(hill.heightAt(0, 0), 3); // en medio sigue la cuesta
  const high = two(6);
  expect(high.heightAt(0, 5)).toBeLessThan(hill.heightAt(0, 0) + 0.2);
  expect(high.heightAt(0, 5)).toBeCloseTo(high.heightAt(0, -4), 1);
});

test("hacia arriba nunca se baja, y en llano no sale ningún muro", () => {
  const f = terraced(
    hill,
    [-20, -9, 3, 14].map((z) => wall(z)),
    [],
  );
  for (const x of [-20, 0, 13])
    for (let z = 25; z > -30; z -= 0.1)
      expect(f.heightAt(x, z - 0.1)).toBeGreaterThanOrEqual(f.heightAt(x, z) - 0.12);
  const level = make(() => 100);
  expect(terraced(level, [wall(0)], []).heightAt(0, -0.5)).toBeCloseTo(100, 3);
});

/** Triángulos que se dibujan, de las celdas normales y de las de bancal. */
function drawn(f: HeightField) {
  const top = surface(f);
  const parts = [top.toNonIndexed(), ...(terraces(f, top) ?? [])];
  return parts.map((g) => Array.from(g.getAttribute("position").array));
}

test("lo dibujado cubre el terreno sin huecos ni solapes y sin rendijas", () => {
  const road = {
    line: [
      [-30, 20],
      [0, 0],
      [30, -20],
    ] as SceneXZ[],
    half: 2.3,
  };
  for (const edge of ["muro", "talud"] as const) {
    const f = terraced(
      hill,
      [-17, -3.3, 9].map((z) => wall(z, { edge })),
      [road],
    );
    expect(f).toBeInstanceOf(TerracedField);
    let area = 0;
    const edges = new Map<string, number>();
    for (const p of drawn(f))
      for (let i = 0; i < p.length; i += 9) {
        const v = [0, 3, 6].map((k) => p.slice(i + k, i + k + 3) as [number, number, number]);
        const [a, b, c] = v as [[number, number, number], [number, number, number], [number, number, number]];
        const twice = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
        expect(twice).toBeGreaterThan(-5e-3); // salvo astillas de redondeo, todas miran hacia arriba
        area += twice / 2;
        v.forEach((q, k) => {
          const [m, n] = [q, v[(k + 1) % 3] as number[]].map((w) => w.map((t) => t.toFixed(3)).join());
          const key = [m, n].sort().join("|");
          if (m !== n) edges.set(key, (edges.get(key) ?? 0) + 1);
        });
      }
    expect(area).toBeCloseTo(100 * 100, 0);
    // Cada lado es de dos triángulos (o de más pares, si se pliega una astilla), salvo el contorno del bloque.
    const loose = [...edges].filter(([key, n]) => {
      if (n % 2 === 0) return false;
      const ends = key.split("|").map((q) => q.split(",").map(Number) as [number, number, number]);
      return !([0, 2] as const).some((axis) => ends.every((q) => Math.abs(Math.abs(q[axis]) - 50) < 1e-3));
    });
    // Quedan unos pocos por redondeo, de un milímetro.
    expect(loose.length / edges.size).toBeLessThan(0.004);
  }
});

test("una ladera grande se calcula en poco tiempo", () => {
  const n = 90;
  const large = new HeightField(
    { x0: -110, z0: -110, step: 2.5, cols: n, rows: n },
    Float32Array.from({ length: n * n }, (_, i) => 200 - Math.floor(i / n) + Math.sin((i % n) / 5)),
  );
  const lines = Array.from({ length: 15 }, (_, k) => {
    const z = -75 + k * 10;
    return wall(0, {
      points: [
        [-80, z],
        [0, z + 3],
        [80, z],
      ],
      edge: "talud",
    });
  });
  const start = performance.now();
  terraced(large, lines, []);
  process.stderr.write(`#${Math.round(performance.now() - start)} ms\n`);
  expect(performance.now() - start).toBeLessThan(2000); // ronda el medio segundo; el margen es para equipos lentos
});

test("un camino que cruza la línea conserva su cuesta", () => {
  const f = terraced(
    hill,
    [wall(0)],
    [
      {
        line: [
          [0, -30],
          [0, 30],
        ],
        half: 2,
      },
    ],
  );
  for (const z of [-3, -1, 0, 1, 3])
    for (const x of [0, 1.8]) expect(f.heightAt(x, z)).toBeCloseTo(hill.heightAt(x, z), 3);
  expect(f.heightAt(8, -1)).toBeGreaterThan(hill.heightAt(8, -1) + 0.3);
});

test("en el borde del terreno, sobre huecos, con quiebros o sin longitud no se rompe", () => {
  const edge = terraced(
    hill,
    [
      wall(0, {
        points: [
          [-80, 0],
          [80, 0],
        ],
      }),
    ],
    [],
  );
  expect(edge.heightAt(-50, -1)).toBeCloseTo(hill.heightAt(-50, -1), 6);
  expect(edge.heightAt(0, -1)).toBeGreaterThan(hill.heightAt(0, -1));
  const holed = make((x, z) => (x === 0 && z === -5 ? Number.NaN : 200 - z * 0.4));
  const f = terraced(holed, [wall(0), wall(-9)], []);
  expect(f.heightAt(0.1, -4.9)).toBeNaN();
  expect(Number.isFinite(f.lowest + f.highest)).toBe(true);
  expect(
    terraced(
      hill,
      [
        wall(0, {
          points: [
            [0, 0],
            [0, 0],
          ],
        }),
      ],
      [],
    ),
  ).toBe(hill);
  const bent = terraced(
    hill,
    [
      wall(0, {
        points: [
          [-16, 4],
          [-12.7, 4.5],
          [-17, -43],
        ],
      }),
    ],
    [],
  );
  for (let x = -40; x < 40; x += 3.1)
    for (let z = -48; z < 40; z += 3.1)
      expect(Math.abs(bent.heightAt(x, z) - hill.heightAt(x, z))).toBeLessThan(3.2);
});

test("los bancales de la finca dan forma al terreno y se eligen por su línea", () => {
  const item: Item = { kind: "bancal", id: "t", points: across(0), edge: "talud", height_m: 2 };
  const fence: Item = { kind: "valla", id: "v", points: across(0), closed: false, height_m: 2 };
  expect(reliefKey([fence])).toBe("");
  expect(withRelief(hill, reliefKey([fence]))).toBe(hill);
  const f = withRelief(hill, reliefKey([fence, item]));
  expect(f.heightAt(0, -1.5)).toBeGreaterThan(hill.heightAt(0, -1.5) + 0.1);
  expect(terraceAt([item, fence], [4, 1])?.id).toBe("t");
  expect(terraceAt([item, fence], [4, 12])).toBeNull();
});
