import { Vector3 } from "three";
import { expect, test } from "vitest";
import { HeightField } from "../scene/heightField";
import type { SceneTree } from "./edits";
import { foliage, wood } from "./model";
import { place } from "./Trees";

const grid = { x0: 0, z0: 0, step: 10, cols: 2, rows: 2 };
const field = new HeightField(grid, new Float32Array([100, 110, 100, 110]));
const tree = (x: number, z: number, more: Partial<SceneTree> = {}): SceneTree => ({
  id: `${x},${z}`,
  origin: [x, z],
  edited: false,
  x,
  z,
  radius_m: 2,
  height_m: 5,
  measured: true,
  color: "#405030",
  ...more,
});

test("cada árbol se apoya en el suelo con su ancho y su altura", () => {
  const p = place(tree(4, 5), field);
  expect(p?.at.toArray()).toEqual([4, 104, 5]);
  const top = new Vector3(0, 1, 0).applyMatrix4(p?.matrix as never);
  expect(top.y).toBeCloseTo(109);
  const side = new Vector3(1, 0, 0).applyMatrix4(p?.matrix as never);
  expect(Math.hypot(side.x - 4, side.z - 5)).toBeCloseTo(2);
});

test("al moverlo sigue siendo el mismo árbol, y donde no hay relieve no se inventa el suelo", () => {
  const a = place(tree(4, 5), field);
  const b = place({ ...tree(4, 5), x: 6 }, field);
  expect(b?.shape).toBe(a?.shape);
  expect(b?.matrix.elements.slice(0, 12)).toEqual(a?.matrix.elements.slice(0, 12));
  expect(place(tree(40, 5), field)).toBeNull();
});

test("el modelo ocupa las medidas que dice: 1 de alto y 1 de radio", () => {
  for (const seed of [1, 2, 3]) {
    for (const g of [foliage(seed, 190, 0.42), foliage(seed, 44, 0.78), foliage(seed, 14, 1.15)]) {
      g.computeBoundingBox();
      const { min, max } = g.boundingBox ?? { min: new Vector3(), max: new Vector3() };
      expect(max.y).toBeGreaterThan(0.93);
      expect(max.y).toBeLessThanOrEqual(1);
      expect(min.y).toBeGreaterThan(0.1);
      expect((max.x - min.x) / 2).toBeGreaterThan(0.85);
      expect((max.x - min.x) / 2).toBeLessThan(1.35);
    }
    const w = wood(seed);
    w.computeBoundingBox();
    expect(w.boundingBox?.min.y).toBeLessThan(0); // el tronco entra en el suelo, aunque esté en cuesta
  }
});
