import {
  BufferAttribute,
  type BufferGeometry,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  LatheGeometry,
  SphereGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

/*
 * Estación de medida a tamaño real, generada aquí: poste, caja, placa solar mirando al sur, antena y la parte que
 * mide, distinta según el tipo. Es genérica: no copia ningún modelo comercial.
 */

export const HEIGHT = 2; // metros; por encima va la etiqueta

const STEEL = "#aab1b8";
const WHITE = "#eef0ee";
const DARK = "#23272f";
const CELL = "#1b2c57";

function paint(g: BufferGeometry, color: string) {
  const flat = g.index ? g.toNonIndexed() : g;
  if (flat !== g) g.dispose();
  flat.deleteAttribute("uv");
  const c = new Color(color);
  const n = flat.getAttribute("position").count;
  const data = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(data, i * 3);
  flat.setAttribute("color", new BufferAttribute(data, 3));
  return flat;
}

const rod = (r: number, from: Vector3, to: Vector3) =>
  new TubeGeometry(new CatmullRomCurve3([from, to]), 1, r, 10, false);

const box = (w: number, h: number, d: number, r: number) => new RoundedBoxGeometry(w, h, d, 3, r);

/** Protector de platos: deja pasar el aire y quita el sol. */
function shield() {
  const profile: Vector2[] = [new Vector2(0, 0.3), new Vector2(0.06, 0.295)];
  for (let i = 0; i < 7; i++) {
    const y = 0.27 - i * 0.04;
    profile.push(new Vector2(0.1, y), new Vector2(0.104, y - 0.008), new Vector2(0.062, y - 0.022));
  }
  profile.push(new Vector2(0.06, 0), new Vector2(0, 0));
  // De abajo arriba, para que las caras miren hacia fuera.
  return new LatheGeometry(profile.reverse(), 28);
}

function cable(points: [number, number, number][]) {
  return new TubeGeometry(new CatmullRomCurve3(points.map((p) => new Vector3(...p))), 24, 0.008, 6, false);
}

function head(kind: string): BufferGeometry[] {
  const arm = (y: number) => paint(rod(0.012, new Vector3(0, y, 0), new Vector3(0.3, y, 0)), STEEL);
  switch (kind) {
    case "temperatura":
    case "humedad_ambiente":
      return [arm(1.62), paint(shield().translate(0.3, 1.31, 0), WHITE)];
    case "luminosidad":
      return [
        arm(1.62),
        paint(new CylinderGeometry(0.045, 0.05, 0.05, 24).translate(0.3, 1.645, 0), DARK),
        paint(
          new SphereGeometry(0.032, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2).translate(0.3, 1.67, 0),
          WHITE,
        ),
      ];
    case "nivel_deposito":
      return [
        arm(1.62),
        paint(new CylinderGeometry(0.035, 0.035, 0.12, 24).translate(0.3, 1.56, 0), DARK),
        paint(new CylinderGeometry(0.035, 0.065, 0.07, 24).translate(0.3, 1.465, 0), WHITE),
      ];
    default: // lo que se mide en la tierra: una sonda clavada, unida a la caja por un cable
      return [
        paint(
          cable([
            [0.03, 0.9, 0.09],
            [0.06, 0.55, 0.12],
            [0.2, 0.06, 0.2],
            [0.38, 0.12, 0.26],
            [0.42, 0.09, 0.26],
          ]),
          DARK,
        ),
        paint(box(0.05, 0.13, 0.035, 0.012).translate(0.42, 0.05, 0.26), DARK),
      ];
  }
}

export function station(kind: string): BufferGeometry {
  const parts = [
    paint(new CylinderGeometry(0.024, 0.024, 2.1, 16).translate(0, 0.65, 0), STEEL), // 40 cm bajo tierra
    paint(new CylinderGeometry(0.028, 0.028, 0.02, 16).translate(0, 1.71, 0), DARK),
    paint(box(0.2, 0.26, 0.11, 0.018).translate(0, 1.03, 0.075), WHITE),
    paint(box(0.206, 0.012, 0.118, 0.004).translate(0, 1.115, 0.075), STEEL),
    paint(new CylinderGeometry(0.012, 0.012, 0.03, 12).translate(0.03, 0.89, 0.09), DARK),
    paint(rod(0.012, new Vector3(0, 1.44, 0), new Vector3(0, 1.44, 0.12)), STEEL),
    paint(
      box(0.36, 0.022, 0.26, 0.006)
        .rotateX((35 * Math.PI) / 180)
        .translate(0, 1.45, 0.17),
      STEEL,
    ),
    paint(
      box(0.33, 0.006, 0.23, 0.002)
        .translate(0, 0.012, 0)
        .rotateX((35 * Math.PI) / 180)
        .translate(0, 1.45, 0.17),
      CELL,
    ),
    paint(new CylinderGeometry(0.006, 0.009, 0.26, 10).translate(-0.06, 1.83, 0), DARK),
    paint(rod(0.008, new Vector3(0, 1.7, 0), new Vector3(-0.06, 1.7, 0)), DARK),
    ...head(kind),
  ];
  const merged = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return merged;
}
