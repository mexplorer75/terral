import {
  ClampToEdgeWrapping,
  DataTexture,
  DoubleSide,
  LinearFilter,
  LinearMipmapLinearFilter,
  MeshLambertMaterial,
  MeshPhongMaterial,
  RepeatWrapping,
  SRGBColorSpace,
} from "three";
import { inked, lane, waves } from "../scene/comic";
import type { Road } from "./api";

/*
 * Materiales de la finca. Las texturas se generan aquí, siempre iguales: no se descarga ni se copia ninguna.
 */

const hash = (x: number, y: number, seed: number) => {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32;
};

/** Ruido suave de 0 a 1 que se repite cada `nx`, `ny` celdas. */
function noise(u: number, v: number, nx: number, ny: number, seed: number) {
  const [x, y] = [u * nx, v * ny];
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [fx, fy] = [x - i, y - j].map((t) => t * t * (3 - 2 * t)) as [number, number];
  const at = (a: number, b: number) => hash((i + a) % nx, (j + b) % ny, seed);
  const mix = (a: number, b: number, t: number) => a + (b - a) * t;
  return mix(mix(at(0, 0), at(1, 0), fx), mix(at(0, 1), at(1, 1), fx), fy);
}

function texture(w: number, h: number, pixel: (u: number, v: number) => [number, number, number, number]) {
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const p = pixel((x + 0.5) / w, (y + 0.5) / h);
      for (let k = 0; k < 4; k++) data[(y * w + x) * 4 + k] = Math.max(0, Math.min(255, p[k] as number));
    }
  const t = new DataTexture(data, w, h);
  t.colorSpace = SRGBColorSpace;
  t.wrapT = RepeatWrapping;
  t.wrapS = ClampToEdgeWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

export const ROAD_REPEAT = 12; // metros de camino que cubre la textura

const SURFACES: Record<Road["surface"], { color: [number, number, number]; rough: number; ruts: number }> = {
  tierra: { color: [172, 160, 142], rough: 46, ruts: 26 },
  grava: { color: [163, 161, 156], rough: 62, ruts: 14 },
  hormigon: { color: [187, 184, 177], rough: 16, ruts: 0 },
};

function roadTexture(surface: Road["surface"]) {
  const { color, rough, ruts } = SURFACES[surface];
  const solid = surface === "hormigon";
  return texture(128, 512, (u, v) => {
    const grain = noise(u, v, 60, 240, 1) * 0.5 + noise(u, v, 12, 48, 2) * 0.3 + noise(u, v, 3, 10, 3) * 0.2;
    let light = (grain - 0.5) * rough;
    // Rodadas: dos bandas algo más claras y lisas; en medio, la tierra suelta más oscura.
    const rut = Math.max(0, 1 - Math.abs(Math.abs(u - 0.5) - 0.23) / 0.13);
    light += ruts * (rut - 0.4);
    if (solid && Math.abs(((v * 3) % 1) - 0.5) > 0.492) light -= 45; // una junta cada 4 m
    const edge = Math.min(u, 1 - u);
    const ragged = 0.02 + 0.09 * (noise(u, v, 4, 40, 4) * 0.6 + noise(u, v, 16, 160, 5) * 0.4);
    const alpha = solid ? 255 : 255 * Math.max(0, Math.min(1, (edge - ragged + 0.03) / 0.05));
    return [color[0] + light, color[1] + light, color[2] + light * 0.9, alpha];
  });
}

export const MESH_REPEAT = 0.3; // metros de valla que cubre la textura: 6 rombos de 5 cm

function meshTexture() {
  const t = texture(128, 128, (u, v) => {
    const near = (d: number) => Math.abs(d - Math.round(d));
    const wire = Math.min(near((u + v) * 6), near((u - v) * 6));
    return [196, 205, 200, 255 * Math.max(0, Math.min(1, (0.16 - wire) / 0.06))];
  });
  t.wrapS = RepeatWrapping;
  return t;
}

const STONE_REPEAT = 2; // metros de muro que cubre la textura

/** Muro de piedra seca: piedras desiguales en hiladas, con la junta oscura. */
export function stoneWall() {
  const [nx, ny] = [7, 11];
  const map = texture(512, 512, (u, v) => {
    const [x, y] = [u * nx, v * ny];
    const [i, j] = [Math.floor(x), Math.floor(y)];
    let [first, second, which] = [9, 9, 0];
    for (let b = -1; b <= 1; b++)
      for (let a = -2; a <= 2; a++) {
        const [cx, cy] = [(i + a + nx * 2) % nx, (j + b + ny) % ny];
        const px = i + a + 0.5 + (hash(cx, cy, 7) - 0.5) * 0.7 + (((j + b + ny) % ny) % 2) * 0.5;
        const py = j + b + 0.5 + (hash(cx, cy, 8) - 0.5) * 0.45;
        const d =
          Math.max(Math.abs(x - px) * 0.95, Math.abs(y - py)) * 0.6 + Math.hypot(x - px, y - py) * 0.4;
        if (d < first) [second, first, which] = [first, d, hash(cx, cy, 9)];
        else if (d < second) second = d;
      }
    const joint = Math.min(1, Math.max(0, (second - first - 0.03) / 0.13));
    const rough = noise(u, v, 60, 60, 3) * 0.6 + noise(u, v, 140, 140, 4) * 0.4 - 0.5;
    const light = (0.3 + 0.7 * joint) * (0.8 + 0.35 * which + rough * 0.3);
    const warm = hash(Math.round(which * 997), 3, 5);
    return [168 * light + 12 * warm, 156 * light + 4 * warm, 138 * light, 255];
  });
  map.wrapS = RepeatWrapping;
  map.repeat.setScalar(1 / STONE_REPEAT);
  return inked(new MeshLambertMaterial({ map }), "stone");
}

export function makeKit() {
  const road = (surface: Road["surface"]) =>
    inked(
      new MeshLambertMaterial({
        map: roadTexture(surface),
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        // Va pegado al suelo: así no parpadea con él.
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -8,
      }),
      "lane",
      lane,
    );
  const kit = {
    camino: { tierra: road("tierra"), grava: road("grava"), hormigon: road("hormigon") },
    solid: inked(new MeshLambertMaterial({ vertexColors: true, side: DoubleSide })),
    water: inked(
      new MeshPhongMaterial({ color: "#53827b", specular: "#9fb4bd", shininess: 60, side: DoubleSide }),
      "water",
      waves,
    ),
    mesh: inked(
      new MeshLambertMaterial({
        map: meshTexture(),
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
      }),
    ),
  };
  const all = [...Object.values(kit.camino), kit.solid, kit.water, kit.mesh];
  return {
    ...kit,
    dispose() {
      for (const m of all) {
        if ("map" in m) m.map?.dispose();
        m.dispose();
      }
    },
  };
}

export type Kit = ReturnType<typeof makeKit>;
