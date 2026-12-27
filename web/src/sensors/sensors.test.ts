import { expect, test } from "vitest";
import type { Sensor } from "./api";
import { agoOf, command, readingOf, stateOf } from "./format";
import { HEIGHT, station } from "./model";

const NOW = Date.parse("2026-12-27T12:00:00Z");
const sensor = (last: Sensor["last"], unit = "°C"): Sensor => ({
  id: 3,
  name: "Bancal",
  kind: "temperatura",
  label: "Temperatura del aire",
  unit,
  x: 0,
  z: 0,
  last,
});
const at = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();

test("sin lecturas lo dice, y un cero es una lectura", () => {
  expect(readingOf(sensor(null))).toBe("Sin lecturas");
  expect(stateOf(sensor(null), NOW)).toBe("sin");
  expect(readingOf(sensor({ at: at(1), value: 0 }))).toBe("0 °C");
  expect(readingOf(sensor({ at: at(1), value: 6.45 }, "pH"))).toMatch(/^pH 6,[45]$/);
});

test("una lectura vieja no pasa por reciente", () => {
  expect(stateOf(sensor({ at: at(59), value: 1 }), NOW)).toBe("reciente");
  expect(stateOf(sensor({ at: at(61), value: 1 }), NOW)).toBe("antigua");
  expect([-3, 5, 125, 60 * 24 * 3].map((m) => agoOf(at(m), NOW))).toEqual([
    "ahora mismo",
    "hace 5 minutos",
    "hace 2 horas",
    "hace 3 días",
  ]);
});

test("la orden de ejemplo no lleva una medida inventada", () => {
  const c = command("http://localhost:5180", 3, "abc");
  expect(c).toContain("http://localhost:5180/api/sensors/3/readings");
  expect(c).toContain("Bearer abc");
  expect(c).toContain('{"value": VALOR}');
});

test("cada tipo tiene su aparato, clavado en el suelo y del tamaño real", () => {
  const kinds = ["temperatura", "humedad_ambiente", "humedad_suelo", "luminosidad", "ph", "nivel_deposito"];
  for (const kind of kinds) {
    const g = station(kind);
    g.computeBoundingBox();
    expect(g.boundingBox?.min.y).toBeLessThan(0);
    expect(g.boundingBox?.max.y).toBeGreaterThan(1.4);
    expect(g.boundingBox?.max.y).toBeLessThanOrEqual(HEIGHT);
    expect(g.getAttribute("color").count).toBe(g.getAttribute("position").count);
  }
});
