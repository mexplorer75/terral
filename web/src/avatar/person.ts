import {
  Bone,
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  LatheGeometry,
  MathUtils,
  Mesh,
  MeshLambertMaterial,
  Skeleton,
  SkinnedMesh,
  SphereGeometry,
  Vector2,
} from "three";
import { inked } from "../scene/comic";
import { join, paint } from "../scene/parts";
import { ball, limb, type Part, solidify, type XYZ } from "./solid";

/*
 * Persona de campo de 1,75 m, generada aquí: sombrero de paja, camisa remangada, pantalón y botas. Mira hacia +z y sale
 * con los brazos separados del cuerpo; `gait.ts` la pone en pie y la hace andar. No representa a nadie.
 */

type Skin = "piel" | "pelo" | "camisa" | "pantalón" | "bota";
type Side = "I" | "D";
type Limb = "hombro" | "codo" | "muñeca" | "cadera" | "rodilla" | "tobillo";
export type Joint = "pelvis" | "tronco" | "pecho" | "cuello" | "cabeza" | `${Limb}${Side}`;

/** Articulaciones: de quién cuelgan y dónde están. Las del lado derecho son el espejo. */
const TREE: [Joint, Joint | null, XYZ][] = [
  ["pelvis", null, [0, 0.93, 0]],
  ["tronco", "pelvis", [0, 1.04, -0.005]],
  ["pecho", "tronco", [0, 1.2, -0.005]],
  ["cuello", "pecho", [0, 1.45, -0.012]],
  ["cabeza", "cuello", [0, 1.55, -0.002]],
  ["hombroI", "pecho", [0.168, 1.395, -0.012]],
  ["codoI", "hombroI", [0.348, 1.18, -0.012]],
  ["muñecaI", "codoI", [0.505, 0.99, 0.008]],
  ["caderaI", "pelvis", [0.088, 0.91, 0]],
  ["rodillaI", "caderaI", [0.096, 0.5, 0.008]],
  ["tobilloI", "rodillaI", [0.098, 0.085, -0.018]],
];
const mirror = ([x, y, z]: XYZ): XYZ => [-x, y, z];
const right = (j: Joint) => (j.endsWith("I") ? `${j.slice(0, -1)}D` : j) as Joint;
const JOINTS = [
  ...TREE,
  ...TREE.filter(([j]) => j.endsWith("I")).map(([j, up, at]): [Joint, Joint | null, XYZ] => [
    right(j),
    up && right(up),
    mirror(at),
  ]),
];
export const PLACE = Object.fromEntries(JOINTS.map(([j, , at]) => [j, at])) as Record<Joint, XYZ>;

function parts() {
  const all: Part<Skin, Joint>[] = [];
  const add = (skin: Skin, bone: Joint, ...at: Part<Skin, Joint>["at"][]) => {
    for (const d of at) all.push({ skin, bone, at: d });
  };
  /** La misma pieza a los dos lados. */
  const both = (skin: Skin, bone: Joint, d: Part<Skin, Joint>["at"]) => {
    add(skin, bone, d);
    add(skin, right(bone), (x, y, z) => d(-x, y, z));
  };

  add("camisa", "pecho", ball([0, 1.27, -0.005], [0.158, 0.19, 0.108]));
  add("camisa", "pecho", limb([-0.05, 1.402, -0.014], [0.05, 1.402, -0.014], 0.06, 0.06, 0.95));
  both("camisa", "pecho", limb([0.05, 1.402, -0.014], [0.14, 1.378, -0.014], 0.06, 0.052, 0.95));
  add("camisa", "pecho", limb([0, 1.4, -0.014], [0, 1.455, -0.012], 0.078, 0.06, 0.9)); // cuello de la camisa
  add("camisa", "tronco", ball([0, 1.08, 0], [0.142, 0.17, 0.104]));
  both("camisa", "hombroI", limb([0.162, 1.378, -0.012], [0.318, 1.216, -0.012], 0.05, 0.05));
  both("camisa", "hombroI", limb([0.308, 1.227, -0.012], [0.326, 1.206, -0.012], 0.051, 0.051)); // vuelta de la manga

  add("piel", "cuello", limb([0, 1.42, -0.014], [0, 1.57, 0], 0.056, 0.052));
  add("piel", "cabeza", ball([0, 1.645, 0], [0.074, 0.098, 0.09]));
  add("piel", "cabeza", ball([0, 1.588, 0.022], [0.056, 0.058, 0.062]));
  add("piel", "cabeza", limb([0, 1.655, 0.085], [0, 1.618, 0.096], 0.007, 0.011)); // nariz
  both("piel", "cabeza", ball([0.076, 1.635, -0.004], [0.012, 0.03, 0.019]));
  both("piel", "codoI", limb([0.325, 1.207, -0.012], [0.4, 1.118, -0.006], 0.037, 0.037));
  both("piel", "codoI", limb([0.4, 1.118, -0.006], [0.502, 0.994, 0.008], 0.037, 0.025));
  both("piel", "muñecaI", limb([0.508, 0.986, 0.01], [0.552, 0.932, 0.016], 0.026, 0.032, 1.1));
  for (const [i, dz] of [0.036, 0.014, -0.008, -0.029].entries()) {
    const long = [0.066, 0.076, 0.072, 0.056][i] as number;
    const from: XYZ = [0.56, 0.922, 0.017 + dz];
    const to: XYZ = [0.56 + long * 0.55, 0.922 - long * 0.84, 0.024 + dz];
    both("piel", "muñecaI", limb(from, to, 0.0125, 0.0105));
  }
  both("piel", "muñecaI", limb([0.522, 0.968, 0.034], [0.545, 0.916, 0.068], 0.015, 0.011));

  add("pelo", "cabeza", ball([0, 1.662, -0.018], [0.08, 0.095, 0.085]));
  add("pelo", "cabeza", ball([0, 1.605, -0.045], [0.062, 0.06, 0.05]));

  add("pantalón", "pelvis", ball([0, 0.955, -0.004], [0.15, 0.1, 0.112]));
  both("pantalón", "caderaI", limb([0.082, 0.9, -0.004], [0.096, 0.52, 0.008], 0.088, 0.057));
  both("pantalón", "rodillaI", limb([0.096, 0.52, 0.008], [0.098, 0.2, -0.012], 0.057, 0.055));
  both("pantalón", "rodillaI", limb([0.098, 0.18, -0.013], [0.098, 0.16, -0.013], 0.057, 0.058)); // bajo

  both("bota", "tobilloI", limb([0.098, 0.17, -0.016], [0.098, 0.07, -0.018], 0.05, 0.05));
  const foot = limb([0.098, 0.046, -0.036], [0.106, 0.034, 0.142], 0.048, 0.042);
  const sole = (y: number) => 0.004 - y; // por debajo, plana
  both("bota", "tobilloI", (x, y, z) => Math.max(foot(x, y, z), sole(y)));
  return all;
}

const COLORS: Record<Skin, string> = {
  piel: "#b98463",
  pelo: "#3a2b22",
  camisa: "#5f7f9c",
  pantalón: "#6c6350",
  bota: "#5a4030",
};

/** Color de un punto: el de su pieza, con el cinturón, las suelas y los cuadros de la camisa. */
function tint(skin: Skin, x: number, y: number, z: number, out: Color) {
  out.set(COLORS[skin]);
  if (skin === "camisa") {
    if (y < 0.985 && Math.abs(x) < 0.2) return out.set("#3b2c22"); // cinturón
    const band = (v: number) =>
      1 - 0.22 * MathUtils.smoothstep(Math.cos((v / 0.075) * Math.PI * 2), 0.1, 0.7);
    out.multiplyScalar(band(y) * band(Math.atan2(x, z + 0.3) * 0.32));
  } else if (skin === "bota" && y < 0.024) out.set("#2c241f");
  return out;
}

const CELL = 0.0105;
const RAY = 0.055; // metros en los que se reparte un vértice entre dos huesos

let made: BufferGeometry | null = null;

/** Se genera una vez, en cerca de un segundo; las siguientes sale hecha. */
const body3d = () => {
  made ??= skinned();
  return made;
};

function skinned() {
  const all = parts();
  const s = solidify(all, [-0.68, -0.02, -0.18], [0.68, 1.78, 0.22], CELL, 0.022);
  const names = JOINTS.map(([j]) => j);
  const child = new Map<Joint, Joint[]>();
  for (const [j, up] of JOINTS) if (up) child.set(up, [...(child.get(up) ?? []), j]);
  const parent = new Map(JOINTS.map(([j, up]) => [j, up]));

  // Lo lejos que queda la carne de cada hueso. Medir hasta el hueso daría el costado al brazo.
  const flesh = new Map(names.map((j) => [j, all.filter((p) => p.bone === j)]));
  const toFlesh = (j: Joint, x: number, y: number, z: number) =>
    Math.max(0, Math.min(...(flesh.get(j) ?? []).map((p) => p.at(x, y, z))));

  const count = s.owner.length;
  const bones = new Uint16Array(count * 4);
  const weights = new Float32Array(count * 4);
  const colors = new Float32Array(count * 3);
  const [color, mixed] = [new Color(), new Color()];
  const cloth = [...new Set(all.map((p) => p.skin))].map((skin) => {
    const of = all.filter((p) => p.skin === skin);
    return { skin, far: (x: number, y: number, z: number) => Math.min(...of.map((p) => p.at(x, y, z))) };
  });
  for (let i = 0; i < count; i++) {
    const [x, y, z] = s.position.subarray(i * 3, i * 3 + 3) as unknown as [number, number, number];
    const { bone, skin } = s.owner[i] as (typeof s.owner)[number];
    // Entre dos materiales el color pasa de uno a otro en un par de centímetros: si no, el borde sale a dientes.
    const own = Math.min(...cloth.map((c) => (c.skin === skin ? c.far(x, y, z) : Infinity)));
    color.setRGB(0, 0, 0);
    let sum = 0;
    for (const c of cloth) {
      const w = Math.max(0, 1 - (c.far(x, y, z) - own) / CELL);
      if (!w) continue;
      sum += w;
      color.add(tint(c.skin, x, y, z, mixed).multiplyScalar(w));
    }
    color.multiplyScalar(1 / sum).toArray(colors, i * 3);
    // Cerca de una articulación manda también el hueso de al lado: ahí la malla se dobla en vez de partirse.
    const up = parent.get(bone);
    const other = bone.startsWith("cadera") ? [bone === "caderaI" ? "caderaD" : "caderaI"] : [];
    const around = [bone, ...(up ? [up] : []), ...(child.get(bone) ?? []), ...other] as Joint[];
    const far = around.map((j) => toFlesh(j, x, y, z));
    const least = Math.min(...far);
    const near = around
      .map((j, k) => ({ j, w: Math.max(0, 1 - ((far[k] as number) - least) / RAY) ** 2 }))
      .sort((a, b) => b.w - a.w)
      .slice(0, 4);
    const total = near.reduce((sum, n) => sum + n.w, 0);
    for (const [k, { j, w }] of near.entries()) {
      bones[i * 4 + k] = names.indexOf(j);
      weights[i * 4 + k] = w / total;
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(s.position, 3));
  g.setAttribute("normal", new BufferAttribute(s.normal, 3));
  g.setAttribute("color", new BufferAttribute(colors, 3));
  g.setAttribute("skinIndex", new BufferAttribute(bones, 4));
  g.setAttribute("skinWeight", new BufferAttribute(weights, 4));
  g.setIndex(new BufferAttribute(s.index, 1));
  return g;
}

/** Sombrero y ojos: van sueltos porque son finos o muy pequeños. En metros desde la articulación de la cabeza. */
function headwear() {
  const profile = [
    [0.212, 0.006],
    [0.205, 0.0],
    [0.16, -0.008],
    [0.105, 0.0],
    [0.098, 0.018],
    [0.094, 0.06],
    [0.08, 0.094],
    [0.055, 0.106],
    [0.02, 0.1],
    [0, 0.098],
  ].map(([r, y]) => new Vector2(r, y));
  const hat = new LatheGeometry(profile, 48);
  const under = new LatheGeometry(
    profile.slice(0, 5).map((p) => new Vector2(p.x, p.y - 0.006)),
    48,
  );
  const band = new LatheGeometry([new Vector2(0.1005, 0.004), new Vector2(0.0985, 0.03)], 48);
  const straw = paint(hat, "#d3b57a");
  // Trenzado: anillos algo más claros y más oscuros.
  const [p, c] = [straw.getAttribute("position"), straw.getAttribute("color")];
  for (let i = 0; i < p.count; i++) {
    const k = 0.9 + 0.14 * Math.sin(Math.hypot(p.getX(i), p.getZ(i)) * 420 + p.getY(i) * 300);
    c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k);
  }
  const tilt = (g: BufferGeometry) => g.scale(1, 1, 1.1).rotateX(-0.09).translate(0, 0.135, -0.004);
  const eyes = [-1, 1].map((s) =>
    paint(
      new SphereGeometry(0.0085, 12, 8).scale(1.15, 0.8, 0.6).translate(s * 0.03, 0.098, 0.083),
      "#20242a",
    ),
  );
  const bead = (color: string, size: XYZ, at: XYZ, turn = 0) =>
    paint(
      new SphereGeometry(1, 12, 8)
        .scale(...size)
        .rotateZ(turn)
        .translate(...at),
      color,
    );
  const face = [
    bead("#8d4f41", [0.021, 0.0035, 0.006], [0, 0.028, 0.08]),
    ...[-1, 1].map((s) => bead("#3a2b22", [0.016, 0.0035, 0.007], [s * 0.031, 0.118, 0.083], s * 0.1)),
  ];
  return join([...face, tilt(straw), tilt(paint(under, "#a88c58")), tilt(paint(band, "#4a3326")), ...eyes]);
}

export interface Figure {
  /** Se coloca con los pies en su origen. */
  object: Group;
  meshes: Mesh[];
  bones: Record<Joint, Bone>;
  dispose: () => void;
}

export function person(): Figure {
  const material = inked(new MeshLambertMaterial({ vertexColors: true }));
  // `side: 2`: al ala del sombrero se le ve también la cara de abajo.
  const straw = inked(new MeshLambertMaterial({ vertexColors: true, side: 2 }));
  const bones = {} as Record<Joint, Bone>;
  for (const [j, up, at] of JOINTS) {
    const bone = new Bone();
    bone.name = j;
    const from = up ? PLACE[up] : [0, 0, 0];
    bone.position.set(at[0] - (from[0] as number), at[1] - (from[1] as number), at[2] - (from[2] as number));
    if (up) bones[up].add(bone);
    bones[j] = bone;
  }
  const body = new SkinnedMesh(body3d(), material);
  body.add(bones.pelvis);
  body.updateMatrixWorld(true);
  body.bind(new Skeleton(JOINTS.map(([j]) => bones[j])));
  body.frustumCulled = false; // la caja de la postura inicial no vale para las demás
  const hat = new Mesh(headwear(), straw);
  bones.cabeza.add(hat);
  for (const m of [body, hat]) m.receiveShadow = true;
  const object = new Group();
  object.add(body);
  return {
    object,
    meshes: [body, hat],
    bones,
    dispose() {
      body.geometry.dispose();
      body.skeleton.dispose();
      hat.geometry.dispose();
      material.dispose();
      straw.dispose();
    },
  };
}
