import { Mesh, MeshBasicMaterial, Raycaster, Vector3 } from "three";
import { expect, test } from "vitest";
import { drape, surface, walls } from "./geometry";
import { HeightField } from "./heightField";

const grid = { x0: -10, z0: -5, step: 2.5, cols: 9, rows: 5 };
const bumpy = (hole?: number) => {
  const y = Float32Array.from({ length: 45 }, (_, i) => 100 + 6 * Math.sin(i * 1.7));
  if (hole !== undefined) y[hole] = Number.NaN;
  return new HeightField(grid, y);
};

const hit = (field: HeightField, x: number, z: number) => {
  const mesh = new Mesh(surface(field), new MeshBasicMaterial());
  return new Raycaster(new Vector3(x, 999, z), new Vector3(0, -1, 0)).intersectObject(mesh)[0];
};

test("la altura es la de la superficie dibujada", () => {
  const field = bumpy();
  for (const [x, z] of [
    [-9.3, -4.1],
    [0.4, 0.9],
    [3.7, 4.6],
    [9.9, -0.2],
  ] as const) {
    expect(field.heightAt(x, z)).toBeCloseTo(hit(field, x, z)?.point.y ?? 0, 4);
  }
});

test("en los puntos de la rejilla da el dato exacto, también en las esquinas", () => {
  const field = bumpy();
  expect(field.heightAt(-10, -5)).toBe(field.at(0, 0));
  expect(field.heightAt(10, 5)).toBe(field.at(4, 8));
  expect(field.heightAt(-5, 0)).toBe(field.at(2, 2));
});

test("fuera o sin dato no hay altura, y ahí queda un hueco", () => {
  expect(bumpy().heightAt(10.1, 0)).toBeNaN();
  const field = bumpy(2 * 9 + 4); // el punto (0, 0)
  expect(field.heightAt(0.3, 0.3)).toBeNaN();
  expect(hit(field, 0.3, 0.3)).toBeUndefined();
  expect(field.lowest).toBeGreaterThan(90);
});

test("el norte de la foto cae al norte del terreno", () => {
  expect(hit(bumpy(), -9.99, -4.99)?.uv?.toArray()).toEqual([expect.closeTo(0, 2), expect.closeTo(1, 2)]);
  expect(hit(bumpy(), 9.99, 4.99)?.uv?.toArray()).toEqual([expect.closeTo(1, 2), expect.closeTo(0, 2)]);
});

test("las paredes miran hacia fuera", () => {
  const g = walls(bumpy(), 80);
  const p = g.getAttribute("position");
  const n = g.getAttribute("normal");
  for (let i = 0; i < p.count; i++) {
    const out = [
      Math.abs(p.getX(i)) === 10 ? p.getX(i) / 10 : 0,
      Math.abs(p.getZ(i)) === 5 ? p.getZ(i) / 5 : 0,
    ];
    expect(n.getX(i) * (out[0] ?? 0) + n.getZ(i) * (out[1] ?? 0)).toBeCloseTo(1, 5);
  }
});

test("la linde se pega al suelo", () => {
  const field = bumpy();
  const line = drape(
    field,
    [
      [-8, -3],
      [7, -3],
      [7, 3],
      [-8, -3],
    ],
    0.5,
  );
  for (let i = 0; i < line.length; i += 3) {
    const [x, y, z] = line.slice(i, i + 3) as [number, number, number];
    expect(y - field.heightAt(x, z)).toBeCloseTo(0.5, 6);
  }
  expect(line.length / 3).toBeGreaterThan(35);
});
