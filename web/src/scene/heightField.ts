import type { SceneXZ } from "../geo/frame";
import type { Terrain } from "../terrain/api";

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
