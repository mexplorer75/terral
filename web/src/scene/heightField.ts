import type { SceneXZ } from "../geo/frame";
import type { Terrain } from "../terrain/api";

type Axis = "x" | "y" | "z";

export type Grid = Pick<Terrain, "x0" | "z0" | "step" | "cols" | "rows">;

/**
 * Altura del suelo en cualquier punto. Interpola sobre los mismos triángulos que se dibujan (`surface`), así que
 * lo que se apoye aquí ni flota ni se hunde. La altura es la real, en metros sobre el nivel del mar.
 */
export class HeightField {
  readonly lowest: number;
  readonly highest: number;

  constructor(
    readonly grid: Grid,
    readonly y: Float32Array,
  ) {
    let low = Infinity;
    let high = -Infinity;
    for (const v of y) {
      if (v < low) low = v;
      if (v > high) high = v;
    }
    this.lowest = low;
    this.highest = high;
  }

  get east() {
    return this.grid.x0 + (this.grid.cols - 1) * this.grid.step;
  }

  get south() {
    return this.grid.z0 + (this.grid.rows - 1) * this.grid.step;
  }

  at(row: number, col: number) {
    return this.y[row * this.grid.cols + col] as number;
  }

  /** El punto de la rejilla más próximo a uno dado, o él mismo si está dentro. */
  clamp(x: number, z: number): SceneXZ {
    const { x0, z0 } = this.grid;
    return [Math.min(Math.max(x, x0), this.east), Math.min(Math.max(z, z0), this.south)];
  }

  /**
   * Distancia hasta donde una línea toca el suelo, o `null`. `way` mide 1. Avanza a saltos de `stride` metros, así
   * que puede pasarse una loma más estrecha que eso.
   */
  hit(
    { from, way }: { from: Record<Axis, number>; way: Record<Axis, number> },
    stride = this.grid.step / 2,
  ): number | null {
    // Tramo de la línea que pasa por encima de la rejilla y puede tocar el suelo.
    let near = 0;
    let far = Infinity;
    const box = [
      ["x", this.grid.x0, this.east],
      ["y", this.lowest - 1, this.highest + 1],
      ["z", this.grid.z0, this.south],
    ] as const;
    for (const [axis, low, high] of box) {
      const a = (low - from[axis]) / way[axis];
      const b = (high - from[axis]) / way[axis];
      if (way[axis] === 0) {
        if (from[axis] < low || from[axis] > high) return null;
        continue;
      }
      near = Math.max(near, Math.min(a, b));
      far = Math.min(far, Math.max(a, b));
    }
    const above = (t: number) =>
      from.y + way.y * t - this.heightAt(...this.clamp(from.x + way.x * t, from.z + way.z * t));
    for (let t = near; t <= far + stride; t += stride) {
      if (!(above(Math.min(t, far)) <= 0)) continue;
      let [low, high] = [Math.max(near, t - stride), Math.min(t, far)];
      for (let i = 0; i < 12; i++) {
        const half = (low + high) / 2;
        if (above(half) <= 0) high = half;
        else low = half;
      }
      return high;
    }
    return null;
  }

  /** `NaN` fuera de la rejilla o donde falta el dato. */
  heightAt(x: number, z: number): number {
    const { x0, z0, step, cols, rows } = this.grid;
    const c = (x - x0) / step;
    const r = (z - z0) / step;
    if (!(c >= 0 && r >= 0 && c <= cols - 1 && r <= rows - 1)) return Number.NaN;
    const col = Math.min(Math.floor(c), cols - 2);
    const row = Math.min(Math.floor(r), rows - 2);
    const u = c - col;
    const v = r - row;
    const ne = this.at(row, col + 1);
    const sw = this.at(row + 1, col);
    if (u + v <= 1) {
      const nw = this.at(row, col);
      return nw + u * (ne - nw) + v * (sw - nw);
    }
    const se = this.at(row + 1, col + 1);
    return se + (1 - u) * (sw - se) + (1 - v) * (ne - se);
  }
}
