import { expect, test } from "vitest";
import { flatten, palette } from "./sketch";

/** Mitad izquierda y mitad derecha de dos colores, con grano. */
function halves(w: number, h: number) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const grain = ((i * 7919) % 41) - 20;
    const c = i % w < w / 2 ? [60, 110, 50] : [190, 160, 120];
    data.set([...c.map((v) => v + grain), 255], i * 4);
  }
  return data;
}
const spread = (d: Uint8ClampedArray, xs: number[], w: number) => {
  const v = xs.map((x) => d[(10 * w + x) * 4] as number);
  return Math.max(...v) - Math.min(...v);
};

test("alisar quita el grano y conserva los bordes", () => {
  const w = 40;
  const noisy = halves(w, 30);
  const smooth = flatten(noisy, w, 30, 4);
  const left = Array.from({ length: 16 }, (_, i) => i + 2);
  expect(spread(noisy, left, w)).toBeGreaterThan(25);
  expect(spread(smooth, left, w)).toBeLessThan(12);
  // A un lado y otro del borde, cada píxel sigue con los suyos.
  expect(smooth[(10 * w + 19) * 4]).toBeLessThan(80);
  expect(smooth[(10 * w + 20) * 4]).toBeGreaterThan(170);
});

test("la paleta encuentra los colores y sale siempre igual", () => {
  const image = flatten(halves(40, 30), 40, 30, 4);
  const colors = palette(image, 2);
  expect(colors).toEqual(palette(image, 2));
  const reds = colors.map((c) => c[0]).sort((a, b) => a - b) as [number, number];
  expect(Math.abs(reds[0] - 60)).toBeLessThan(10);
  expect(Math.abs(reds[1] - 190)).toBeLessThan(10);
});

test("con menos colores que huecos no falla", () => {
  expect(palette(new Uint8ClampedArray(400).fill(90), 9)).toHaveLength(9);
});
