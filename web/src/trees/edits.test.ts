import { Vector3 } from "three";
import { expect, test } from "vitest";
import type { SceneXZ } from "../geo/frame";
import { commit, redo, start, undo } from "../history";
import { HeightField } from "../scene/heightField";
import type { Edit, Tree } from "./api";
import { change, detected, merge, newTree, remove, type SceneTree } from "./edits";
import { pick } from "./pick";

const tree = (x: number, z: number, radius_m = 2): Tree => ({
  x,
  z,
  radius_m,
  height_m: 4,
  measured: true,
  color: "#405030",
});
const RING: SceneXZ[] = [
  [-50, -50],
  [50, -50],
  [50, 50],
  [-50, 50],
  [-50, -50],
];
const found = detected([tree(0, 0), tree(10, 0), tree(20, 0)]);
const at = (i: number) => found[i] as SceneTree;
const places = (trees: SceneTree[]) => trees.map((t) => [t.x, t.z]);

test("quitar, mover y añadir se aplican sobre lo detectado", () => {
  let edits = remove([], [at(0)]);
  edits = change(edits, at(1), { x: 12, height_m: 6 });
  const added = newTree(found, 30, 5, null);
  edits = change(edits, added, {});
  const trees = merge(found, edits, RING);
  expect(places(trees)).toEqual([
    [20, 0],
    [12, 0],
    [30, 5],
  ]);
  expect(trees[0]).toBe(at(2)); // los que no se tocan son el mismo objeto
  expect(trees[1]).toMatchObject({ id: at(1).id, height_m: 6, measured: false, edited: true });
  // Al moverlo otra vez no se acumula otra corrección, y quitar el añadido no deja rastro.
  edits = change(edits, trees[1] as SceneTree, { x: 13 });
  edits = remove(edits, [added]);
  expect(edits).toHaveLength(2);
  expect(places(merge(found, edits, RING))).toEqual([
    [20, 0],
    [13, 0],
  ]);
});

test("una búsqueda nueva que mueve un poco los árboles no resucita los quitados", () => {
  const edits = remove([], [at(0)]);
  const again = detected([tree(0.6, -0.4), tree(10, 0), tree(20, 0)]);
  expect(places(merge(again, edits, RING))).toEqual([
    [10, 0],
    [20, 0],
  ]);
  // Pero si ahí ya no hay ninguno, no se quita el de al lado.
  expect(merge(detected([tree(10, 0)]), edits, RING)).toHaveLength(1);
});

test("lo puesto a mano fuera de la linde no se enseña", () => {
  const edits = change([], newTree(found, 80, 0, null), {});
  expect(merge(found, edits, RING)).toHaveLength(3);
});

test("arrastrar es un solo paso al deshacer", () => {
  const step = (id: string): Edit[] => [{ id, origin: [0, 0], tree: null }];
  let h = start<Edit>([]);
  for (const id of ["a", "b", "c"]) h = commit(h, step(id), "mover-1");
  h = commit(h, step("d"), "mover-2");
  h = commit(h, step("e"));
  h = commit(h, step("f"));
  expect(h.past).toHaveLength(4);
  h = undo(undo(undo(h)));
  expect(h.edits).toEqual(step("c"));
  expect(undo(undo(h)).edits).toEqual([]);
  expect(redo(h).edits).toEqual(step("d"));
  expect(commit(h, step("z")).future).toEqual([]);
});

test("un árbol nuevo se parece a los que hay", () => {
  const some = detected([tree(0, 0, 0.5), tree(5, 0, 3), tree(9, 0, 3)]);
  expect(newTree(some, 6, 0, null)).toMatchObject({ radius_m: 3, color: "#405030", origin: null });
  expect(newTree([], 6, 0, null).radius_m).toBeGreaterThan(1);
  expect(newTree(some, 6, 0, tree(0, 0, 1.4)).radius_m).toBe(1.4);
});

// Una loma de 30 m de alto cruza el terreno por x = 25.
const size = 41;
const hill = new HeightField(
  { x0: -50, z0: -50, step: 2.5, cols: size, rows: size },
  Float32Array.from({ length: size * size }, (_, i) =>
    Math.max(0, 30 - 4 * Math.abs(-50 + (i % size) * 2.5 - 25)),
  ),
);
const line = (from: Vector3, to: Vector3) => ({ from, way: to.clone().sub(from).normalize() });

test("la línea llega al suelo donde toca", () => {
  const from = new Vector3(-40, 20, 3);
  const l = line(from, new Vector3(-10, 0, 7));
  const p = from.clone().addScaledVector(l.way, hill.hit(l) ?? Number.NaN);
  expect(p.distanceTo(new Vector3(-10, 0, 7))).toBeLessThan(0.02);
  // Desde fuera de la rejilla y hacia abajo en vertical también; hacia el cielo, nada.
  expect(hill.hit(line(new Vector3(0, 90, 200), new Vector3(0, 0, 0)))).toBeCloseTo(Math.hypot(90, 200), 1);
  expect(hill.hit(line(new Vector3(0, 90, 0), new Vector3(0, 0, 0)))).toBeCloseTo(90, 1);
  expect(hill.hit(line(from, new Vector3(0, 60, 0)))).toBeNull();
});

test("se elige el árbol de delante, no el de detrás ni el que tapa la loma", () => {
  const trees = detected([tree(0, 0), tree(8, 0), tree(40, 0)]);
  const eye = new Vector3(-30, 6, 0);
  const crown = (x: number, up = 2) => new Vector3(x, up, 0);
  expect(pick(line(eye, crown(0)), trees, hill, 0.01)).toBe(trees[0]);
  expect(pick(line(eye, crown(40)), trees.slice(2), hill, 0.01)).toBeNull();
  // Casi: solo cuenta con margen.
  const near = line(eye, crown(0, 5));
  expect(pick(near, trees.slice(0, 1), hill, 0)).toBeNull();
  expect(pick(near, trees.slice(0, 1), hill, 0.05)).toBe(trees[0]);
});
