import { Box3, type Mesh } from "three";
import { expect, test } from "vitest";
import type { SceneXZ } from "../geo/frame";
import { HeightField } from "../scene/heightField";
import type { Fence, Hut, Item, Pond, Road } from "./api";
import { build, discard } from "./build";
import { areaOf, fromDraft, movePoint, occupied, sizeOf, valid } from "./items";
import { makeKit } from "./kit";
import { along, curve, outward, roundRing } from "./shape";

// Ladera del 30 % hacia el este con ondas, a 300 m de altitud.
const grid = { x0: -60, z0: -60, step: 2, cols: 61, rows: 61 };
const field = new HeightField(
  grid,
  Float32Array.from({ length: 61 * 61 }, (_, i) => {
    const [x, z] = [(i % 61) * 2 - 60, Math.floor(i / 61) * 2 - 60];
    return 300 + x * 0.3 + Math.sin(x / 5) * Math.cos(z / 7);
  }),
);
const kit = makeKit();
const square: SceneXZ[] = [
  [-10, -10],
  [10, -10],
  [10, 10],
  [-10, 10],
];
const road: Road = {
  kind: "camino",
  id: "r",
  points: [
    [-40, 0],
    [0, 12],
    [40, 0],
  ],
  width_m: 4,
  surface: "tierra",
};
const pond: Pond = { kind: "balsa", id: "p", points: square, height_m: 0.6, edge: "lamina" };
const hut: Hut = {
  kind: "caseta",
  id: "h",
  x: 5,
  z: 5,
  width_m: 4,
  length_m: 6,
  height_m: 2.6,
  angle_deg: 0,
  roof: "teja",
};
const fence: Fence = { kind: "valla", id: "v", points: square, closed: true, height_m: 2 };

function points(m: Mesh) {
  const p = m.geometry.getAttribute("position");
  return Array.from({ length: p.count }, (_, i) => [p.getX(i), p.getY(i), p.getZ(i)] as const);
}

test("el camino pasa por sus puntos, con su ancho y pegado al suelo", () => {
  const g = build(road, field, kit);
  const all = points(g.children[0] as Mesh);
  for (const [x, z] of road.points)
    expect(Math.min(...all.map((p) => Math.hypot(p[0] - x, p[2] - z)))).toBeLessThan(0.5);
  for (const [x, y, z] of all) expect(y - field.heightAt(x, z)).toBeCloseTo(0.05, 3);
  const [first, last] = [all[0], all[all.length - all.length / 6]];
  expect(Math.hypot((first?.[0] ?? 0) - (last?.[0] ?? 0), (first?.[2] ?? 0) - (last?.[2] ?? 0))).toBeCloseTo(
    4,
    1,
  );
});

test("el agua de una balsa en cuesta queda llana y por encima de todo el suelo de dentro", () => {
  for (const edge of ["lamina", "hormigon"] as const) {
    const g = build({ ...pond, edge }, field, kit);
    const water = points(g.children[1] as Mesh);
    const level = water[0]?.[1] ?? 0;
    expect(new Set(water.map((p) => p[1])).size).toBe(1);
    for (let x = -10; x <= 10; x += 0.5)
      for (let z = -10; z <= 10; z += 0.5) expect(field.heightAt(x, z)).toBeLessThan(level);
    // Y el muro o el talud llega al suelo por todas partes, sin dejar hueco debajo.
    const wall = new Box3().setFromObject(g.children[0] as Mesh);
    expect(wall.min.y).toBeLessThan(field.heightAt(-10, 0));
    expect(wall.max.y).toBeGreaterThan(level);
    for (const v of (g.children[0] as Mesh).geometry.getAttribute("position").array) expect(v).not.toBeNaN();
  }
});

test("la caseta no flota ni se hunde en una cuesta, y mide lo que dice", () => {
  for (const roof of ["teja", "chapa", "plana"] as const) {
    const g = build({ ...hut, roof }, field, kit);
    const b = new Box3().setFromObject(g);
    expect(b.min.y).toBeLessThan(field.heightAt(3, 5));
    expect(b.max.y).toBeGreaterThan(field.heightAt(7, 5) + 2.6);
    expect(b.max.y).toBeLessThan(field.heightAt(7, 5) + 5);
    expect(b.max.x - b.min.x).toBeGreaterThan(4);
    expect(b.max.x - b.min.x).toBeLessThan(5);
    expect(b.max.z - b.min.z).toBeLessThan(7);
  }
  const turned = new Box3().setFromObject(build({ ...hut, angle_deg: 90 }, field, kit));
  expect(turned.max.x - turned.min.x).toBeGreaterThan(6);
});

test("la valla cerrada da la vuelta entera, con un poste en cada esquina", () => {
  const g = build(fence, field, kit);
  expect((g.children[2] as unknown as { count: number }).count).toBe(33); // 80 m cada 2,5 m, y el del cierre
  expect(sizeOf(fence)).toBe("80 m");
  expect(sizeOf({ ...fence, closed: false })).toBe("60 m");
  expect(g.userData.item).toBe("v");
  discard(g);
});

test("lo dibujado fuera del relieve o encima de un hueco no da alturas rotas", () => {
  const holed = new HeightField(grid, field.y.with(30 * 61 + 30, Number.NaN));
  const far: SceneXZ[] = [
    [0, 0],
    [500, 0],
    [500, 80],
  ];
  const items: Item[] = [
    { ...road, points: far },
    { ...pond, points: far },
    { ...hut, x: 900 },
    { ...fence, points: far },
  ];
  for (const item of items)
    for (const m of build(item, holed, kit).children)
      expect((m as Mesh).geometry.getAttribute("position").array.some(Number.isNaN)).toBe(false);
});

test("un contorno se redondea sin puntos repetidos, y ocho puntos dan casi un círculo", () => {
  for (const ring of [square, square.toReversed()]) {
    const r = roundRing(ring, 2);
    expect(areaOf(r)).toBeGreaterThan(380);
    expect(areaOf(r)).toBeLessThan(400);
    for (const [i, [x, z]] of outward(r).entries()) {
      expect(Math.hypot(x, z)).toBeGreaterThan(0.95);
      expect(x * (r[i]?.[0] ?? 0) + z * (r[i]?.[1] ?? 0)).toBeGreaterThan(0); // hacia fuera
    }
  }
  const eight = Array.from({ length: 8 }, (_, i): SceneXZ => {
    const a = (i / 8) * 2 * Math.PI;
    return [Math.cos(a) * 10, Math.sin(a) * 10];
  });
  const radii = roundRing(eight, 2).map(([x, z]) => Math.hypot(x, z));
  expect(Math.max(...radii) - Math.min(...radii)).toBeLessThan(0.5);
});

test("las líneas conservan sus extremos y aguantan puntos repetidos", () => {
  const twice: SceneXZ[] = [
    [0, 0],
    [0, 0],
    [10, 0],
    [10, 0],
  ];
  expect(curve(twice, 1).length).toBe(11);
  expect(
    curve(
      [
        [1, 1],
        [1, 1],
      ],
      1,
    ),
  ).toEqual([]);
  expect(along(twice, 3).at(-1)).toEqual([10, 0]);
});

test("un borrador da un elemento cuando tiene bastantes puntos y no se cruza", () => {
  const draft = (kind: Item["kind"], n: number) =>
    fromDraft({ kind, points: square.slice(0, n), closed: false }, [], "x");
  expect(draft("camino", 1)).toBeNull();
  expect(draft("camino", 2)).toMatchObject({ kind: "camino", width_m: 4 });
  expect(draft("balsa", 2)).toBeNull();
  expect(draft("balsa", 3)).not.toBeNull();
  expect(draft("caseta", 1)).toMatchObject({ x: -10, z: -10, roof: "teja" });
  const [a, b, c, d] = square as [SceneXZ, SceneXZ, SceneXZ, SceneXZ];
  expect(fromDraft({ kind: "balsa", points: [a, c, b, d], closed: false }, [])).toBeNull();
  expect(valid(movePoint(pond, 1, [0, 30]))).toBe(false);
  // El siguiente repite las medidas del último, pero no su forma.
  const next = fromDraft({ kind: "camino", points: [a, b], closed: false }, [{ ...road, width_m: 6 }], "y");
  expect(next).toEqual({ kind: "camino", id: "y", points: [a, b], width_m: 6, surface: "tierra" });
});

test("no deja árboles dentro de lo construido, y sí al lado", () => {
  const at = (item: Item, x: number, z: number) => occupied([item])(x, z);
  expect([at(pond, 0, 0), at(pond, 11, 0), at(pond, 13, 0)]).toEqual([true, true, false]);
  expect([at(road, -40, 1.5), at(road, -40, 3), at(road, 0, 0)]).toEqual([true, false, false]);
  // Girada 90°, lo largo de la caseta va de este a oeste.
  const turned = { ...hut, angle_deg: 90 };
  expect([at(hut, 7.5, 5), at(turned, 7.5, 5), at(turned, 5, 7.5)]).toEqual([false, true, false]);
  expect(at(fence, 0, -10)).toBe(false);
});
