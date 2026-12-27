import {
  BufferAttribute,
  BufferGeometry,
  CapsuleGeometry,
  Color,
  Group,
  MathUtils,
  Mesh,
  MeshLambertMaterial,
  SphereGeometry,
} from "three";
import { inked } from "../scene/comic";
import { join, paint } from "../scene/parts";
import { ball, limb, type Part, solidify, type XYZ } from "./solid";

/*
 * Cernícalo vulgar, macho: 34 cm de largo y 75 de envergadura, generado aquí. Mira hacia +z. El cuerpo es una malla
 * continua y las alas y la cola están hechas pluma a pluma, para que se abran y se doblen al volar.
 */

type Skin = "cuerpo" | "cabeza" | "pico" | "pata";
const RUFOUS = "#a9592f";
const CREAM = "#e3cba2";
const GREY = "#7d8794";
const DARK = "#2e2826";
const { lerp, smoothstep, clamp } = MathUtils;

function torso() {
  const parts: Part<Skin, "cuerpo">[] = [];
  const add = (skin: Skin, ...at: Part<Skin, "cuerpo">["at"][]) => {
    for (const d of at) parts.push({ skin, bone: "cuerpo", at: d });
  };
  add("cuerpo", ball([0, -0.002, 0.015], [0.041, 0.04, 0.075]));
  add("cuerpo", limb([0, 0.003, -0.02], [0, 0.006, -0.1], 0.034, 0.014));
  add("cuerpo", limb([0, 0.008, 0.055], [0, 0.02, 0.088], 0.032, 0.026));
  add("cabeza", ball([0, 0.026, 0.104], [0.027, 0.0265, 0.031]));
  add("pico", limb([0, 0.022, 0.127], [0, 0.0185, 0.138], 0.0068, 0.0036));
  add("pico", limb([0, 0.0185, 0.138], [0, 0.0115, 0.1405], 0.0036, 0.0012));
  for (const s of [-1, 1])
    add("pata", limb([s * 0.017, -0.033, -0.02], [s * 0.015, -0.034, -0.055], 0.0048, 0.0036));
  const s = solidify(parts, [-0.07, -0.07, -0.13], [0.07, 0.07, 0.16], 0.0033, 0.014);

  const colors = new Float32Array(s.owner.length * 3);
  const c = new Color();
  const mix = new Color();
  for (const [i, part] of s.owner.entries()) {
    const [x, y, z] = s.position.subarray(i * 3, i * 3 + 3) as unknown as [number, number, number];
    if (part.skin === "pico") c.set(z > 0.1345 ? "#30333a" : "#d9b13c");
    else if (part.skin === "pata") c.set("#dfae2e");
    else {
      // Lomo rojizo con motas, pecho crema con rayas y cabeza gris con bigotera.
      const side = smoothstep(y + Math.abs(x) * 0.25, -0.004, 0.008);
      c.set(CREAM).lerp(mix.set(RUFOUS), side);
      const spot = Math.sin(x * 420 + Math.floor(z * 75) * 2) * Math.sin(z * 235);
      if (spot > 0.55 && z < 0.07) c.lerp(mix.set(DARK), side > 0.5 ? 0.85 : 0.6);
      const head = smoothstep(z, 0.07, 0.088);
      c.lerp(mix.set(y < 0.012 ? "#e9dcc2" : GREY), head);
      if (z > 0.108 && z < 0.119 && y < 0.024 && Math.abs(x) > 0.012) c.set("#4a4f58");
    }
    c.toArray(colors, i * 3);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(s.position, 3));
  g.setAttribute("normal", new BufferAttribute(s.normal, 3));
  g.setAttribute("color", new BufferAttribute(colors, 3));
  g.setIndex(new BufferAttribute(s.index, 1));
  const eyes = [-1, 1].flatMap((k) => [
    paint(new SphereGeometry(0.0058, 12, 8).translate(k * 0.0206, 0.031, 0.115), "#d9b13c"),
    paint(new SphereGeometry(0.0052, 12, 8).translate(k * 0.0217, 0.0313, 0.1158), "#14110f"),
  ]);
  const flat = g.toNonIndexed();
  g.dispose();
  return join([flat, ...eyes]);
}

interface Feather {
  at: XYZ;
  /** Hacia dónde apunta: 0, hacia atrás; π/2, hacia fuera (+x). */
  way: number;
  long: number;
  wide: number;
  /** Color a lo largo, de 0 (cañón) a 1 (punta). */
  color: (t: number, out: Color) => Color;
  /** Afilada como las de la punta del ala. */
  sharp?: boolean;
}

/** Láminas con forma de pluma, algo curvadas, con su nervio. */
function plumage(all: Feather[]) {
  const position: number[] = [];
  const color: number[] = [];
  const index: number[] = [];
  const c = new Color();
  const STEPS = 9;
  for (const [n, f] of all.entries()) {
    const [dx, dz] = [Math.sin(f.way), -Math.cos(f.way)];
    const from = position.length / 3;
    for (let i = 0; i <= STEPS; i++) {
      const t = i / STEPS;
      const tip = f.sharp ? 1 - t ** 3 : 1 - t ** 7;
      const half = (f.wide / 2) * Math.sqrt(Math.max(0, tip)) * (0.6 + 0.4 * Math.min(1, t * 4));
      for (const k of [-1, 0, 1]) {
        const d = f.long * t;
        position.push(
          f.at[0] + dx * d - dz * half * k,
          // Cada una monta un poco sobre la siguiente, y la punta cae.
          f.at[1] + (k === 0 ? 0.0016 : 0) - k * 0.0014 - 0.05 * f.long * t * t + (n % 2) * 0.0003,
          f.at[2] + dz * d + dx * half * k,
        );
        f.color(t, c);
        if (k === 0) c.multiplyScalar(0.72);
        color.push(c.r, c.g, c.b);
      }
    }
    for (let i = 0; i < STEPS; i++)
      for (const k of [0, 1]) {
        const a = from + i * 3 + k;
        index.push(a, a + 1, a + 3, a + 1, a + 4, a + 3);
      }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(position), 3));
  g.setAttribute("color", new BufferAttribute(new Float32Array(color), 3));
  g.setIndex(index);
  const flat = g.toNonIndexed();
  g.dispose();
  flat.computeVertexNormals();
  return flat;
}

const solid = (hex: string) => {
  const base = new Color(hex);
  return (_: number, out: Color) => out.copy(base);
};
const [dark, rufous, cream, grey, white] = [DARK, RUFOUS, "#eadcc0", GREY, "#f3efe6"].map(
  (h) => new Color(h),
) as [Color, Color, Color, Color, Color];
/** Barreado: franjas oscuras sobre un fondo. */
const barred =
  (base: Color, every: number, from = 0) =>
  (t: number, out: Color) =>
    out.copy(t > from && (t * every) % 1 < 0.38 ? dark : base);

const ARM = 0.125; // del hombro a la muñeca
const HAND = 0.075;

/** Hueso de un ala con sus coberteras: rojizas por arriba y crema por debajo. */
function sleeve(long: number, r0: number, r1: number) {
  const g = new CapsuleGeometry(1, 1, 4, 10).rotateZ(-Math.PI / 2);
  const p = g.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const t = clamp(p.getX(i) + 0.5, 0, 1);
    const r = lerp(r0, r1, t);
    p.setXYZ(i, t * long + (p.getX(i) + 0.5 - t) * r, p.getY(i) * r * 0.75, p.getZ(i) * r * 1.5);
  }
  g.computeVertexNormals();
  const out = paint(g, RUFOUS);
  const [q, c] = [out.getAttribute("position"), out.getAttribute("color")];
  for (let i = 0; i < q.count; i++) if (q.getY(i) < 0) c.setXYZ(i, cream.r, cream.g, cream.b);
  return out;
}

function innerWing() {
  const list: Feather[] = [];
  for (let i = 0; i < 11; i++) {
    const t = i / 10;
    list.push({
      at: [lerp(-0.008, ARM, t), 0, -0.004],
      way: lerp(-0.06, 0.2, t),
      long: lerp(0.098, 0.108, t),
      wide: 0.025,
      color: (u, out) => (u > 0.95 ? out.copy(cream) : barred(new Color("#6d5a4c"), 5, 0.25)(u, out)),
    });
  }
  const cover = (y: number, long: number, color: Feather["color"], n: number): Feather[] =>
    Array.from({ length: n }, (_, i) => ({
      at: [lerp(-0.01, ARM, i / (n - 1)), y, 0.004] as XYZ,
      way: lerp(-0.05, 0.18, i / (n - 1)),
      long,
      wide: 0.022,
      color,
    }));
  const spotted: Feather["color"] = (t, out) => out.copy(t > 0.72 && t < 0.88 ? dark : rufous);
  const under: Feather["color"] = (t, out) => out.copy(t > 0.75 && t < 0.88 ? grey : cream);
  return join([
    sleeve(ARM, 0.013, 0.0095),
    plumage([
      ...list,
      ...cover(0.0055, 0.062, spotted, 11),
      ...cover(0.0085, 0.036, spotted, 12),
      ...cover(-0.0055, 0.06, under, 11),
      ...cover(-0.008, 0.034, solid("#eadcc0"), 11),
    ]),
  ]);
}

function outerWing() {
  const list: Feather[] = [];
  for (let i = 0; i < 10; i++) {
    const t = i / 9;
    list.push({
      at: [lerp(0.002, HAND, t), 0, lerp(-0.003, 0.003, t)],
      way: lerp(0.24, 1.27, t ** 1.1),
      long: lerp(0.112, 0.168, smoothstep(t, 0, 0.85)) - (i === 9 ? 0.012 : 0),
      wide: lerp(0.025, 0.019, t),
      sharp: true,
      color: (u, out) => (u < 0.55 && (u * 9) % 1 > 0.55 ? out.copy(grey) : out.copy(dark)),
    });
  }
  const cover = (y: number, scale: number, color: Feather["color"]): Feather[] =>
    Array.from({ length: 9 }, (_, i) => ({
      at: [lerp(0, HAND * 0.95, i / 8), y, 0.004] as XYZ,
      way: lerp(0.2, 1.2, i / 8),
      long: lerp(0.06, 0.05, i / 8) * scale,
      wide: 0.019,
      color,
    }));
  return join([
    sleeve(HAND, 0.0095, 0.005),
    plumage([
      ...list,
      ...cover(0.0045, 1, solid("#3c332f")),
      ...cover(0.007, 0.6, solid(RUFOUS)),
      ...cover(-0.0045, 1, solid("#eadcc0")),
    ]),
  ]);
}

/** Media cola: se abre girando cada mitad. */
function halfTail() {
  return plumage(
    Array.from({ length: 6 }, (_, i) => ({
      at: [i * 0.0022, -i * 0.0012, 0] as XYZ,
      way: -0.1 + i * 0.095,
      long: 0.158 - i * 0.004,
      wide: 0.025,
      color: (t: number, out: Color) => out.copy(t > 0.94 ? white : t > 0.78 ? dark : grey),
    })),
  );
}

function mirrored(g: BufferGeometry) {
  const m = g.clone().scale(-1, 1, 1);
  // Al reflejar, las caras se dan la vuelta: se cambia el orden de sus vértices.
  for (const name of ["position", "normal", "color"]) {
    const a = m.getAttribute(name) as BufferAttribute;
    const d = a.array as Float32Array;
    for (let i = 0; i < d.length; i += 9)
      for (let k = 0; k < 3; k++) {
        const t = d[i + 3 + k] as number;
        d[i + 3 + k] = d[i + 6 + k] as number;
        d[i + 6 + k] = t;
      }
  }
  return m;
}

export interface Bird {
  object: Group;
  /** `phase` va de 0 a 1 en cada aleteo; `beat`, de planear (0) a batir a fondo (1); `hover`, de volar (0) a cernirse (1). */
  pose: (p: { phase: number; beat: number; hover: number; bank: number; climb: number }) => void;
  dispose: () => void;
}

let made: BufferGeometry[] | null = null;

/** Se genera una vez: cuerpo, ala interior y exterior, media cola y sus reflejos. */
function pieces() {
  if (!made) {
    const [inner, outer, tail] = [innerWing(), outerWing(), halfTail()];
    made = [torso(), inner, outer, tail, mirrored(inner), mirrored(outer), mirrored(tail)];
  }
  return made;
}

export function bird(): Bird {
  const skin = inked(new MeshLambertMaterial({ vertexColors: true }));
  // `side: 2`: a las plumas se les ven las dos caras.
  const plume = inked(new MeshLambertMaterial({ vertexColors: true, side: 2 }));
  const object = new Group();
  const body = new Group();
  body.rotation.order = "YXZ";
  object.add(body);
  const shapes = pieces();
  body.add(new Mesh(shapes[0], skin));
  const sides = [1, -1].map((side) => {
    const [i, o, t] = [0, 1, 2].map((k) => new Mesh(shapes[k + (side > 0 ? 1 : 4)], plume)) as unknown as [
      Mesh,
      Mesh,
      Mesh,
    ];
    const shoulder = new Group();
    shoulder.position.set(side * 0.03, 0.016, 0.04);
    shoulder.rotation.order = "YZX";
    const wrist = new Group();
    wrist.position.set(side * ARM, 0, 0);
    wrist.rotation.order = "YZX";
    shoulder.add(i, wrist);
    wrist.add(o);
    t.position.set(0, 0.006, -0.088);
    body.add(shoulder, t);
    return { side, shoulder, wrist, tail: t };
  });

  return {
    object,
    pose({ phase, beat, hover, bank, climb }) {
      const a = phase * Math.PI * 2;
      const up = Math.sin(a);
      // La muñeca va con retraso: al subir el ala se recoge y al bajar se abre.
      const late = Math.sin(a - 0.9);
      const rising = smoothstep(Math.cos(a), -0.2, 0.9) * beat;
      body.position.y = -0.012 * up * beat;
      body.rotation.set(-0.12 - 0.62 * hover - climb * 0.5, 0, bank);
      for (const { side, shoulder, wrist, tail: t } of sides) {
        shoulder.rotation.set(
          -0.1 - 0.25 * hover,
          side * (-0.16 + 0.12 * rising),
          side * (0.1 + beat * (0.12 + 0.62 * up)),
        );
        wrist.rotation.set(0, side * (0.2 + 0.42 * rising), side * (-0.04 + beat * (0.4 * late - 0.12)));
        t.rotation.set(0.12 + 0.35 * hover, -side * (0.14 * hover - 0.04), 0);
      }
    },
    dispose() {
      for (const g of shapes) g.dispose();
      skin.dispose();
      plume.dispose();
    },
  };
}
