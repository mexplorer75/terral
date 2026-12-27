import { expect, test } from "vitest";
import { type LonLat, localFrame } from "../geo/frame";
import * as d from "./draft";

const frame = localFrame([-3.52, 36.75]);
const pts = (...xy: [number, number][]) => xy.map(([x, y]) => frame.toLonLat([x, -y]));
const shape = (closed: boolean, ...xy: [number, number][]): d.Shape => ({ points: pts(...xy), closed });
const FIELD: [number, number][] = [
  [0, 0],
  [120, 0],
  [120, 80],
  [0, 80],
];

test("mide en metros reales", () => {
  const m = d.measure(shape(true, ...FIELD));
  expect(m.area).toBeCloseTo(9600, 0);
  expect(m.perimeter).toBeCloseTo(400, 1);
  expect(m.problem).toBeNull();
});

test.each([
  ["sin cerrar", shape(false, ...FIELD), /Cierra/],
  ["vacío", shape(false), /primera/],
  ["dos puntos", shape(false, [0, 0], [50, 0]), /tres/],
  ["cruzado", shape(true, [0, 0], [100, 100], [100, 0], [0, 90]), /cruzan/],
  ["pequeño", shape(true, [0, 0], [5, 0], [5, 5]), /menos/],
  ["enorme", shape(true, [0, 0], [1200, 0], [1200, 50]), /1000 m/],
])("explica por qué no se guarda: %s", (_, s, message) => {
  expect(d.measure(s).problem).toMatch(message);
});

test("deshacer y rehacer; un cambio nuevo olvida lo deshecho", () => {
  let x = d.startDraft();
  const [a, b, c] = pts(...FIELD) as [LonLat, LonLat, LonLat];
  x = d.commit(x, d.addPoint(x.shape, a));
  x = d.commit(x, d.addPoint(x.shape, b));
  x = d.undo(x);
  expect(x.shape.points).toEqual([a]);
  expect(d.redo(x).shape.points).toEqual([a, b]);
  x = d.commit(x, d.addPoint(x.shape, c));
  expect(d.redo(x)).toBe(x);
  expect(d.undo(d.undo(d.undo(x))).shape.points).toEqual([]);
});

test("insertar en el último lado y quitar hasta reabrir", () => {
  const s = shape(true, [0, 0], [100, 0], [100, 100]);
  const mids = d.midpoints(s);
  expect(mids).toHaveLength(3);
  const bigger = d.insertPoint(s, 2, mids[2] as LonLat);
  expect(bigger.points[3]).toEqual(mids[2]);
  expect(d.removePoint(bigger, 3)).toEqual(s);
  expect(d.removePoint(s, 0).closed).toBe(false);
});

test("mover con el teclado son metros hacia el norte y el este", () => {
  const [x, z] = frame.toScene(d.nudge([-3.52, 36.75], 5, 2));
  expect(x).toBeCloseTo(5, 3);
  expect(z).toBeCloseTo(-2, 3);
});

test("formatos", () => {
  expect(d.formatArea(9600)).toBe("9.600 m²");
  expect(d.formatArea(18230)).toBe("1,82 ha");
  expect(d.formatLength(1250)).toBe("1,25 km");
});
