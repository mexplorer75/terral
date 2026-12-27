import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  IcosahedronGeometry,
  SRGBColorSpace,
  TubeGeometry,
  Vector3,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

/*
 * Árbol generado aquí, sin modelos de terceros. Es un frutal genérico: por la foto no se sabe la especie.
 * Mide 1 de alto y 1 de radio de copa; cada árbol lo estira a sus medidas.
 */

/** Azar repetible: el mismo árbol sale igual siempre. */
export function random(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Bultos que forman la copa: centro y radio. El primero es el cuerpo. */
function lumps(rnd: () => number) {
  const list: [Vector3, number][] = [[new Vector3(0, 0.6, 0), 0.62]];
  const n = 6;
  for (let i = 0; i < n; i++) {
    const a = ((i + rnd() * 0.7) / n) * Math.PI * 2;
    list.push([new Vector3(Math.cos(a) * 0.5, 0.46 + rnd() * 0.26, Math.sin(a) * 0.5), 0.36 + rnd() * 0.12]);
  }
  list.push([new Vector3((rnd() - 0.5) * 0.3, 0.76, (rnd() - 0.5) * 0.3), 0.42]);
  return list;
}

const FLAT = 0.52; // los bultos son más anchos que altos: la copa ocupa de 0,2 a 1

/**
 * Follaje: `cards` ramilletes repartidos por la superficie de los bultos. La normal apunta hacia fuera de la copa y
 * no de la hoja, para que la luz la modele como un volumen. El color de cada vértice es la sombra propia.
 */
export function foliage(seed: number, cards: number, size: number) {
  const rnd = random(seed);
  const parts = lumps(rnd);
  const total = parts.reduce((sum, [, r]) => sum + r * r, 0);
  const position: number[] = [];
  const normal: number[] = [];
  const uv: number[] = [];
  const color: number[] = [];
  const index: number[] = [];
  const out = new Vector3();
  const side = new Vector3();
  const up = new Vector3();
  const face = new Vector3();
  const middle = new Vector3(0, 0.5, 0);

  for (const [center, r] of parts) {
    const n = Math.max(3, Math.round((cards * r * r) / total));
    const spin = rnd() * 7;
    for (let i = 0; i < n; i++) {
      // Espiral de Fibonacci: reparte sin dejar calvas.
      const y = 1 - (2 * (i + 0.5)) / n;
      const a = i * 2.399963 + spin;
      const ring = Math.sqrt(1 - y * y);
      out.set(Math.cos(a) * ring, y, Math.sin(a) * ring);
      const at = out.clone().multiplyScalar(r * (0.82 + rnd() * 0.2));
      at.y *= FLAT;
      at.add(center);

      face
        .copy(out)
        .add(side.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5))
        .normalize();
      side
        .set(-face.z, 0.001, face.x)
        .normalize()
        .applyAxisAngle(face, rnd() * 6.28);
      up.crossVectors(face, side);
      const s = size * (0.8 + rnd() * 0.5);
      const from = position.length / 3;
      for (const [u, v] of [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ] as const) {
        const p = at
          .clone()
          .addScaledVector(side, (u - 0.5) * s)
          .addScaledVector(up, (v - 0.5) * s * 0.75);
        position.push(p.x, Math.min(Math.max(p.y, 0.14), 1), p.z);
        const n3 = p.clone().sub(middle);
        n3.y *= 1.6;
        n3.normalize().addScaledVector(out, 0.7).normalize();
        normal.push(n3.x, n3.y, n3.z);
        uv.push(u, v);
        // Más oscuro abajo y hacia dentro, donde llega menos cielo.
        const height = Math.min(1, Math.max(0, (p.y - 0.2) / 0.7));
        const outer = Math.min(1, Math.hypot(p.x, (p.y - 0.55) / FLAT, p.z));
        const shade = (0.55 + 0.45 * height) * (0.65 + 0.35 * outer) * (0.92 + rnd() * 0.16);
        color.push(shade, shade, shade);
      }
      // Las dos caras comparten normal: por detrás se ilumina igual.
      const [p0, p1, p2, p3] = [from, from + 1, from + 2, from + 3];
      index.push(p0, p1, p2, p0, p2, p3, p2, p1, p0, p3, p2, p0);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(position), 3));
  g.setAttribute("normal", new BufferAttribute(new Float32Array(normal), 3));
  g.setAttribute("uv", new BufferAttribute(new Float32Array(uv), 2));
  g.setAttribute("color", new BufferAttribute(new Float32Array(color), 3));
  g.setIndex(index);
  return g;
}

/** La misma copa como bultos lisos, para el estilo dibujo. `few` deja solo los que se distinguen de lejos. */
export function puffs(seed: number, detail: number, few = false) {
  const all = lumps(random(seed));
  const some = few ? [all[0], all[2], all[4], all.at(-1)] : all;
  const parts = some.flatMap((lump) => {
    if (!lump) return [];
    const [center, r] = lump;
    const g = new IcosahedronGeometry(r * 0.96, detail);
    g.deleteAttribute("uv");
    return [g.scale(1, FLAT, 1).translate(center.x, center.y, center.z)];
  });
  const merged = mergeGeometries(parts);
  for (const g of parts) g.dispose();
  return merged;
}

/** Tronco y ramas principales. Las medidas a lo ancho son fracciones del radio de copa. */
export function wood(seed: number) {
  const rnd = random(seed + 99);
  const limb = (points: Vector3[], thick: number, thin: number, sides: number) => {
    const curve = new CatmullRomCurve3(points);
    const g = new TubeGeometry(curve, 5, 1, sides, false);
    const p = g.getAttribute("position");
    const t = g.getAttribute("uv");
    const v = new Vector3();
    // Se afina hacia la punta.
    for (let i = 0; i < p.count; i++) {
      const along = t.getX(i);
      const c = curve.getPointAt(along);
      v.fromBufferAttribute(p, i)
        .sub(c)
        .multiplyScalar(thick + (thin - thick) * along)
        .add(c);
      p.setXYZ(i, v.x, v.y, v.z);
    }
    return g;
  };
  const fork = new Vector3((rnd() - 0.5) * 0.12, 0.3, (rnd() - 0.5) * 0.12);
  const parts = [limb([new Vector3(0, -0.12, 0), new Vector3(0.02, 0.1, 0.01), fork], 0.12, 0.08, 7)];
  for (let i = 0; i < 4; i++) {
    const a = ((i + rnd() * 0.6) / 4) * Math.PI * 2;
    const reach = 0.35 + rnd() * 0.2;
    parts.push(
      limb(
        [
          fork,
          new Vector3(Math.cos(a) * reach * 0.5, 0.44, Math.sin(a) * reach * 0.5),
          new Vector3(Math.cos(a) * reach, 0.62 + rnd() * 0.12, Math.sin(a) * reach),
        ],
        0.06,
        0.02,
        5,
      ),
    );
  }
  const merged = mergeGeometries(parts);
  for (const g of parts) g.dispose();
  return merged;
}

/** Ramillete de hojas en grises claros: el color lo pone cada árbol. */
export function leafTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 512;
  const g = canvas.getContext("2d");
  if (!g) throw new Error("El navegador no ha podido dibujar las hojas.");
  const rnd = random(7);
  // Fondo del mismo tono y transparente: sin él, los bordes de las hojas salen negros de lejos.
  g.fillStyle = "rgb(190 190 190 / 0.004)";
  g.scale(2, 2);
  g.fillRect(0, 0, 256, 256);
  const leaves = 330;
  for (let i = 0; i < leaves; i++) {
    const a = rnd() * Math.PI * 2;
    const r = Math.sqrt(rnd()) * 112;
    const tone = Math.round(135 + (i / leaves) * 95 + rnd() * 25);
    const long = 9 + rnd() * 5;
    g.save();
    g.translate(128 + Math.cos(a) * r, 128 + Math.sin(a) * r);
    g.rotate(a + (rnd() - 0.5) * 1.8);
    g.beginPath();
    g.moveTo(-long, 0);
    g.quadraticCurveTo(0, -long * 0.55, long, 0);
    g.quadraticCurveTo(0, long * 0.55, -long, 0);
    g.fillStyle = `rgb(${tone} ${tone} ${tone})`;
    g.fill();
    g.strokeStyle = `rgb(${tone - 30} ${tone - 30} ${tone - 30})`;
    g.lineWidth = 0.8;
    g.beginPath();
    g.moveTo(-long, 0);
    g.lineTo(long, 0);
    g.stroke();
    g.restore();
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}
