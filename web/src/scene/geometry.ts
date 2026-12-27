import { BufferAttribute, BufferGeometry, Color } from "three";
import type { SceneXZ } from "../geo/frame";
import type { HeightField } from "./heightField";

/** Superficie del terreno. La textura va de 0 a 1 de borde a borde, con el norte arriba. */
export function surface(field: HeightField): BufferGeometry {
  const { x0, z0, step, cols, rows } = field.grid;
  const position = new Float32Array(cols * rows * 3);
  const uv = new Float32Array(cols * rows * 2);
  for (let r = 0, i = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++, i++) {
      const y = field.at(r, c);
      // Un punto sin dato no entra en ningún triángulo; aquí solo se evita que ensucie los cálculos.
      position.set([x0 + c * step, Number.isNaN(y) ? field.lowest : y, z0 + r * step], i * 3);
      uv.set([c / (cols - 1), 1 - r / (rows - 1)], i * 2);
    }
  }
  const index = new Uint32Array((cols - 1) * (rows - 1) * 6);
  let n = 0;
  const triangle = (a: number, b: number, c: number) => {
    // Sumar contagia el NaN: si falta una esquina, ahí queda un hueco.
    if (Number.isNaN((field.y[a] as number) + (field.y[b] as number) + (field.y[c] as number))) return;
    index[n++] = a;
    index[n++] = b;
    index[n++] = c;
  };
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const nw = r * cols + c;
      const sw = nw + cols;
      triangle(nw, sw, nw + 1);
      triangle(nw + 1, sw, sw + 1);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(position, 3));
  g.setAttribute("uv", new BufferAttribute(uv, 2));
  g.setIndex(new BufferAttribute(index.subarray(0, n), 1));
  g.computeVertexNormals();
  return g;
}

const TOPSOIL = new Color("#a99580");
const SUBSOIL = new Color("#6b5a4e");

/** Paredes de tierra alrededor del terreno, hasta `base`. */
export function walls(field: HeightField, base: number): BufferGeometry {
  const { x0, z0, step, cols, rows } = field.grid;
  // Contorno en el sentido de las agujas del reloj visto desde arriba: las caras miran hacia fuera.
  const edge: [row: number, col: number][] = [];
  for (let c = 0; c < cols - 1; c++) edge.push([0, c]);
  for (let r = 0; r < rows - 1; r++) edge.push([r, cols - 1]);
  for (let c = cols - 1; c > 0; c--) edge.push([rows - 1, c]);
  for (let r = rows - 1; r > 0; r--) edge.push([r, 0]);

  const position: number[] = [];
  const color: number[] = [];
  edge.forEach(([r, c], i) => {
    const [r2, c2] = edge[(i + 1) % edge.length] as [number, number];
    const y = field.at(r, c);
    const y2 = field.at(r2, c2);
    if (Number.isNaN(y + y2)) return;
    const a = [x0 + c * step, y, z0 + r * step];
    const b = [x0 + c2 * step, y2, z0 + r2 * step];
    const a0 = [a[0] as number, base, a[2] as number];
    const b0 = [b[0] as number, base, b[2] as number];
    position.push(...a, ...b, ...a0, ...b, ...b0, ...a0);
    for (const top of [true, true, false, true, false, false]) color.push(...(top ? TOPSOIL : SUBSOIL));
  });
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(position), 3));
  g.setAttribute("color", new BufferAttribute(new Float32Array(color), 3));
  g.computeVertexNormals();
  return g;
}

/** Línea `[x, y, z, …]` pegada al suelo, con un punto por metro como mínimo para no cortar lomas. */
export function drape(field: HeightField, ring: SceneXZ[], lift: number): number[] {
  const out: number[] = [];
  ring.slice(1).forEach((b, i) => {
    const a = ring[i] as SceneXZ;
    const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1])));
    for (let k = i === 0 ? 0 : 1; k <= steps; k++) {
      const x = a[0] + ((b[0] - a[0]) * k) / steps;
      const z = a[1] + ((b[1] - a[1]) * k) / steps;
      const y = field.heightAt(x, z);
      if (!Number.isNaN(y)) out.push(x, y + lift, z);
    }
  });
  return out;
}
