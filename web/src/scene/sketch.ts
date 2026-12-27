import { Color, DataTexture, LinearFilter, LinearMipmapLinearFilter, Vector3 } from "three";
import type { SceneXZ } from "../geo/frame";
import { type Patch, withSpot } from "./comic";
import type { Grid } from "./heightField";

/*
 * El suelo como dibujo: la foto se alisa y cada punto toma el más parecido de unos pocos colores sacados de ella. Los
 * bordes de las manchas se calculan al pintar, así que son nítidos también a pie.
 */

const SIDE = 1024; // píxeles de lado como mucho: sobra, porque no lleva detalle
export const COLORS = 9;

export interface Sketch {
  texture: DataTexture;
  /** Colores que se buscan en la foto alisada y los que se pintan en su lugar. */
  from: Vector3[];
  to: Vector3[];
}

/**
 * Filtro de Kuwahara: cada píxel toma la media del cuadrante más parejo de los cuatro que lo rodean. Borra el grano y
 * respeta los bordes. Con sumas acumuladas tarda lo mismo sea cual sea el radio.
 */
export function flatten(
  rgba: Uint8ClampedArray,
  w: number,
  h: number,
  r: number,
): Uint8ClampedArray<ArrayBuffer> {
  const W = w + 1;
  const sums = [0, 1, 2, 3].map(() => new Float64Array(W * (h + 1))) as [
    Float64Array,
    Float64Array,
    Float64Array,
    Float64Array,
  ];
  for (let y = 0; y < h; y++) {
    const row = [0, 0, 0, 0];
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const [a, b, c] = [rgba[i], rgba[i + 1], rgba[i + 2]] as [number, number, number];
      const l = 0.3 * a + 0.59 * b + 0.11 * c;
      [a, b, c, l * l].forEach((v, k) => {
        row[k] = (row[k] as number) + v;
        const s = sums[k] as Float64Array;
        s[(y + 1) * W + x + 1] = (s[y * W + x + 1] as number) + (row[k] as number);
      });
    }
  }
  const box = (s: Float64Array, x0: number, y0: number, x1: number, y1: number) =>
    (s[y1 * W + x1] as number) -
    (s[y0 * W + x1] as number) -
    (s[y1 * W + x0] as number) +
    (s[y0 * W + x0] as number);
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let least = Infinity;
      const i = (y * w + x) * 4;
      for (let q = 0; q < 4; q++) {
        const x0 = Math.max(0, q & 1 ? x : x - r);
        const x1 = Math.min(w, (q & 1 ? x + r : x) + 1);
        const y0 = Math.max(0, q & 2 ? y : y - r);
        const y1 = Math.min(h, (q & 2 ? y + r : y) + 1);
        const n = (x1 - x0) * (y1 - y0);
        const a = box(sums[0], x0, y0, x1, y1) / n;
        const b = box(sums[1], x0, y0, x1, y1) / n;
        const c = box(sums[2], x0, y0, x1, y1) / n;
        const l = 0.3 * a + 0.59 * b + 0.11 * c;
        const spread = box(sums[3], x0, y0, x1, y1) / n - l * l;
        if (spread < least) {
          least = spread;
          out[i] = a;
          out[i + 1] = b;
          out[i + 2] = c;
        }
      }
      out[i + 3] = 255;
    }
  return out;
}

type RGB = [number, number, number];

/** Los `k` colores que mejor resumen una imagen. Siempre los mismos para la misma imagen. */
export function palette(rgba: Uint8ClampedArray, k: number): RGB[] {
  const every = Math.max(1, Math.floor(rgba.length / 4 / 6000));
  const some: RGB[] = [];
  for (let i = 0; i < rgba.length; i += every * 4)
    some.push([rgba[i] as number, rgba[i + 1] as number, rgba[i + 2] as number]);
  const light = (c: RGB) => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
  const sorted = some.toSorted((a, b) => light(a) - light(b));
  let centers = Array.from(
    { length: k },
    (_, i) => sorted[Math.floor(((i + 0.5) / k) * sorted.length)] as RGB,
  );
  for (let turn = 0; turn < 12; turn++) {
    const sum = centers.map(() => [0, 0, 0, 0]);
    for (const c of some) {
      let [best, least] = [0, Infinity];
      centers.forEach((m, i) => {
        const d = (c[0] - m[0]) ** 2 + (c[1] - m[1]) ** 2 + (c[2] - m[2]) ** 2;
        if (d < least) [best, least] = [i, d];
      });
      const s = sum[best] as number[];
      for (const [j, v] of [...c, 1].entries()) s[j] = (s[j] as number) + v;
    }
    centers = centers.map((m, i) => {
      const [r, g, b, n] = sum[i] as [number, number, number, number];
      return n ? [r / n, g / n, b / n] : m;
    });
  }
  return centers;
}

/** El mismo color, más vivo y claro, como de rotulador. */
function lively([r, g, b]: RGB) {
  const c = new Color().setRGB(r / 255, g / 255, b / 255, "srgb");
  const hsl = c.getHSL({ h: 0, s: 0, l: 0 }, "srgb");
  return c.setHSL(hsl.h, Math.min(0.62, hsl.s * 1.55 + 0.05), 0.2 + hsl.l * 0.78, "srgb");
}

export async function sketchOf(photo: Blob, grid: Grid, ring: SceneXZ[]): Promise<Sketch> {
  const image = await createImageBitmap(photo);
  const scale = Math.min(1, SIDE / Math.max(image.width, image.height));
  const [w, h] = [Math.round(image.width * scale), Math.round(image.height * scale)];
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = [w, h];
  const g = canvas.getContext("2d", { willReadFrequently: true });
  if (!g) throw new Error("El navegador no ha podido preparar el dibujo.");
  g.imageSmoothingQuality = "high";
  g.drawImage(image, 0, 0, w, h);
  image.close();
  const smooth = flatten(flatten(g.getImageData(0, 0, w, h).data, w, h, 4), w, h, 3);
  const from = palette(smooth, COLORS);

  // La parcela va en la transparencia: fuera de ella el dibujo es más pálido.
  g.clearRect(0, 0, w, h);
  g.scale(w / ((grid.cols - 1) * grid.step), h / ((grid.rows - 1) * grid.step));
  g.translate(-grid.x0, -grid.z0);
  g.beginPath();
  for (const [i, [x, z]] of ring.entries()) i ? g.lineTo(x, z) : g.moveTo(x, z);
  g.closePath();
  g.fill();
  const mask = g.getImageData(0, 0, w, h).data;
  // Una textura de datos empieza por abajo: se le da la vuelta.
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const [i, o] = [(y * w + x) * 4, ((h - 1 - y) * w + x) * 4];
      for (let k = 0; k < 3; k++) data[o + k] = smooth[i + k] as number;
      data[o + 3] = mask[i + 3] as number;
    }
  const texture = new DataTexture(data, w, h);
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return {
    texture,
    from: from.map((c) => new Vector3(...c).divideScalar(255)),
    to: from.map((c) => new Vector3().setFromColor(lively(c))),
  };
}

/** Pinta el suelo con la paleta del dibujo. */
export function patches({ from, to }: Sketch): Patch {
  return (shader) => {
    withSpot(shader);
    shader.uniforms.fromColors = { value: from };
    shader.uniforms.toColors = { value: to };
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>\nuniform vec3 fromColors[${COLORS}];\nuniform vec3 toColors[${COLORS}];`,
      )
      .replace(
        "#include <map_fragment>",
        `
// Un temblor de unos centímetros, para que los bordes parezcan hechos a mano.
vec2 shake = vec2(sin(vSpot.y * 3.1 + sin(vSpot.x * 1.7)), sin(vSpot.x * 2.7 + sin(vSpot.y * 2.1))) * 0.0002;
vec4 seen = texture2D(map, vMapUv + shake);
float first = 1e9;
float second = 1e9;
vec3 one = vec3(0.0);
vec3 two = vec3(0.0);
for (int i = 0; i < ${COLORS}; i++) {
  vec3 d = seen.rgb - fromColors[i];
  float far = dot(d, d);
  if (far < first) { second = first; two = one; first = far; one = toColors[i]; }
  else if (far < second) { second = far; two = toColors[i]; }
}
float gap = sqrt(second) - sqrt(first);
diffuseColor.rgb = mix(mix(one, two, 0.5), one, smoothstep(0.0, max(fwidth(gap), 1e-4) * 1.2, gap));
diffuseColor.rgb = mix(mix(diffuseColor.rgb, vec3(0.78, 0.82, 0.87), 0.42), diffuseColor.rgb, smoothstep(0.45, 0.55, seen.a));`,
      );
  };
}
