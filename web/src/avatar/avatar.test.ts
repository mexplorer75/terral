import { Box3, Vector3 } from "three";
import { expect, test } from "vitest";
import type { Item } from "../farm/api";
import { HeightField } from "../scene/heightField";
import type { SceneTree } from "../trees/edits";
import { bird } from "./bird";
import { CRUISE, DASH, type Flight, fly } from "./flight";
import { advance, RUN, step, strike, WALK } from "./gait";
import { GIRTH, placeOf, startNear } from "./obstacles";
import { PLACE, person } from "./person";
import { clearance, move, type Walk } from "./walk";

const grid = { x0: -50, z0: -50, step: 2, cols: 51, rows: 51 };
const flat = new HeightField(grid, new Float32Array(51 * 51).fill(10));
const tree = {
  id: "t",
  x: 0,
  z: 10,
  radius_m: 2,
  height_m: 4,
  color: "#446633",
  measured: false,
} as SceneTree;
const hut: Item = {
  id: "h",
  kind: "caseta",
  x: 0,
  z: 10,
  width_m: 4,
  length_m: 8,
  height_m: 2.6,
  angle_deg: 90,
  roof: "teja",
};
const pond: Item = {
  id: "b",
  kind: "balsa",
  points: [
    [-8, 6],
    [8, 6],
    [8, 20],
    [-8, 20],
  ],
  height_m: 1,
  edge: "lamina",
};
const fence: Item = {
  id: "v",
  kind: "valla",
  points: [
    [-20, 8],
    [20, 8],
  ],
  closed: false,
  height_m: 2,
};
const start = (): Walk => ({ x: 0, y: 10, z: 0, heading: 0, speed: 0, pace: 0, phase: 0 });

/** Anda hacia el sur (+z), o en la dirección que se diga, tantos segundos. */
function go(place: ReturnType<typeof placeOf>, seconds: number, view = 0, run = false, dt = 1 / 30) {
  const w = start();
  for (let t = 0; t < seconds; t += dt) move(w, { ahead: 1, right: 0, up: 0, run }, view, dt, place);
  return w;
}

test("camina y corre a su velocidad, y se para", () => {
  const open = placeOf(flat, [], []);
  expect(go(open, 5).z).toBeCloseTo(WALK * 5, 0);
  expect(go(open, 5, 0, true).z).toBeCloseTo(RUN * 5, -1);
  const w = go(open, 2);
  let frames = 0;
  while (move(w, { ahead: 0, right: 0, up: 0, run: false }, 0, 1 / 30, open)) frames++;
  expect(w.speed).toBe(0);
  expect(frames).toBeLessThan(40);
});

test("la derecha es la derecha de la cámara", () => {
  const w = start();
  // Mirando al sur, la derecha es el oeste.
  for (let i = 0; i < 60; i++)
    move(w, { ahead: 0, right: 1, up: 0, run: false }, 0, 1 / 30, placeOf(flat, [], []));
  expect(w.x).toBeLessThan(-2);
  expect(Math.abs(w.z)).toBeLessThan(0.5);
});

test("no atraviesa vallas, casetas ni balsas, tampoco corriendo ni a tirones", () => {
  for (const dt of [1 / 60, 0.05]) {
    expect(go(placeOf(flat, [], [fence]), 6, 0, true, dt).z).toBeLessThanOrEqual(8 - GIRTH + 0.01);
    // Girada 90°, la caseta tiene 4 m de norte a sur.
    const front = go(placeOf(flat, [], [hut]), 6, 0, true, dt).z;
    expect(front).toBeLessThanOrEqual(8 - GIRTH + 0.01);
    expect(front).toBeGreaterThan(7);
    // La balsa para al pie del talud, antes del agua.
    expect(go(placeOf(flat, [], [pond]), 6, 0, true, dt).z).toBeLessThan(6 - 1.2);
  }
});

test("contra una valla en diagonal resbala, y un tronco se rodea", () => {
  const slid = go(placeOf(flat, [], [fence]), 12, 0.6);
  expect(slid.z).toBeLessThan(8);
  expect(slid.x).toBeGreaterThan(7);
  const w = start();
  w.x = 0.1; // casi de frente
  const place = placeOf(flat, [tree], []);
  for (let i = 0; i < 600; i++) {
    move(w, { ahead: 1, right: 0, up: 0, run: false }, 0, 1 / 30, place);
    expect(Math.hypot(w.x - tree.x, w.z - tree.z)).toBeGreaterThan(0.24 + GIRTH - 0.01);
  }
  expect(w.z).toBeGreaterThan(12);
});

test("no se sale del terreno y sube al camino", () => {
  expect(go(placeOf(flat, [], []), 60).z).toBeLessThanOrEqual(50);
  const road: Item = {
    id: "c",
    kind: "camino",
    points: [
      [-10, 0],
      [10, 0],
    ],
    width_m: 4,
    surface: "tierra",
  };
  const place = placeOf(flat, [], [road]);
  expect(place.floor(0, 1.9)).toBeCloseTo(10.05);
  expect(place.floor(0, 2.1)).toBeCloseTo(10);
});

test("empieza en un sitio libre de la parcela", () => {
  const ring: [number, number][] = [
    [-20, -20],
    [20, -20],
    [20, 30],
    [-20, 30],
  ];
  const at = startNear(placeOf(flat, [], [pond]), ring, [0, 12]);
  expect(at).not.toBeNull();
  const [x, z] = at as [number, number];
  expect(Math.abs(x) > 9 || z < 5 || z > 21).toBe(true);
  // Fuera de la linde se busca dentro.
  const [far] = startNear(placeOf(flat, [], []), ring, [45, 0]) as [number, number];
  expect(far).toBeLessThanOrEqual(20);
});

test("la cámara no se mete en la caseta ni en el suelo", () => {
  const head = [0, 11.5, 0] as const;
  expect(clearance(placeOf(flat, [], []), head, [0, 0, 1], 4)).toBeCloseTo(4);
  expect(clearance(placeOf(flat, [], [{ ...hut, z: 5 }]), head, [0, 0, 1], 4)).toBeLessThan(3);
  expect(clearance(placeOf(flat, [], []), head, [0, -0.6, 0.8], 4)).toBeLessThan(2.3);
});

test("el pie que pisa no patina", () => {
  for (const speed of [0.8, WALK, 3, RUN]) {
    const dt = 1e-3;
    let before = step(0.3 * 0.28, speed);
    for (let p = advance(0.3 * 0.28, speed, dt); p < 0.5 * 0.28; p = advance(p, speed, dt)) {
      const now = step(p, speed);
      if (now.pitch === 0 && before.pitch === 0) expect(before.ahead - now.ahead).toBeCloseTo(speed * dt, 5);
      before = now;
    }
  }
});

test("los pies llegan al suelo y no se hunden, también en cuesta", () => {
  const f = person();
  const p = new Vector3();
  for (const speed of [0, WALK, RUN])
    for (const slope of [-0.3, 0, 0.3])
      for (let phase = 0; phase < 1; phase += 0.05) {
        strike(f, phase, speed, (ahead) => ahead * slope);
        f.object.updateMatrixWorld(true);
        const lows = [f.bones.tobilloI, f.bones.tobilloD].map((b) => {
          b.getWorldPosition(p);
          return p.y - p.z * slope - PLACE.tobilloI[1];
        });
        expect(Math.min(...lows)).toBeGreaterThan(-0.06);
        if (speed < RUN) expect(Math.min(...lows)).toBeLessThan(0.06);
      }
  f.dispose();
});

const aloft = (y = 40): Flight => ({
  ...start(),
  y,
  rise: 0,
  bank: 0,
  beat: 1,
  hover: 1,
  clock: 0,
});
/** Vuela hacia el sur tantos segundos y da la menor distancia a lo que tuvo debajo. */
function soar(f: Flight, place: ReturnType<typeof placeOf>, seconds: number, o = {}, dt = 1 / 30) {
  let least = Infinity;
  for (let t = 0; t < seconds; t += dt) {
    fly(f, { ahead: 1, right: 0, up: 0, run: false, ...o }, 0, dt, place);
    least = Math.min(least, f.y - place.over(f.x, f.z));
  }
  return least;
}

test("el pájaro vuela, sube, baja y se queda quieto en el aire", () => {
  const open = placeOf(flat, [], []);
  const f = aloft();
  soar(f, open, 3);
  expect(f.speed).toBeGreaterThan(CRUISE * 0.95);
  expect(f.y).toBe(40);
  soar(f, open, 2, { ahead: 0, up: 1 });
  expect(f.y).toBeGreaterThan(46);
  soar(f, open, 6, { ahead: 0 });
  const [x, y, z] = [f.x, f.y, f.z];
  soar(f, open, 2, { ahead: 0 });
  expect([f.x, f.y, f.z]).toEqual([x, y, z]);
  expect(f.hover).toBeCloseTo(1, 1);
  // Por mucho que baje, no toca el suelo.
  expect(soar(f, open, 20, { ahead: 0, up: -1 })).toBeGreaterThan(0.39);
  // Ni se va del terreno, ni sube sin fin.
  soar(f, open, 20, { run: true });
  expect(f.z).toBeLessThanOrEqual(50);
  soar(f, open, 80, { ahead: 0, up: 1 });
  expect(f.y).toBeLessThanOrEqual(310);
});

test("el pájaro pasa por encima de árboles, casetas, balsas y vallas", () => {
  for (const [trees, items] of [
    [[tree], []],
    [[], [hut]],
    [[], [pond]],
    [[], [fence]],
  ] as [SceneTree[], Item[]][])
    for (const run of [false, true])
      for (const dt of [1 / 60, 0.05]) {
        const place = placeOf(flat, trees, items);
        const f = { ...aloft(11.2), z: -30, speed: run ? DASH : CRUISE };
        expect(soar(f, place, 5, { run }, dt)).toBeGreaterThan(0.35);
        expect(f.z).toBeGreaterThan(8);
      }
});

test("con menos movimiento, parado no pide más fotogramas", () => {
  const open = placeOf(flat, [], []);
  const still = { ahead: 0, right: 0, up: 0, run: false };
  expect(fly(aloft(), still, 0, 1 / 30, open, true)).toBe(false);
  expect(fly(aloft(), still, 0, 1 / 30, open)).toBe(true);
});

test("en los giros se inclina hacia dentro", () => {
  const f = { ...aloft(), speed: CRUISE };
  for (let i = 0; i < 12; i++)
    fly(f, { ahead: 0, right: 1, up: 0, run: false }, 0, 1 / 30, placeOf(flat, [], []));
  const b = bird();
  b.pose({ phase: 0, beat: 0, hover: 0, bank: f.bank, climb: 0 });
  b.object.updateMatrixWorld(true);
  // Mira hacia +z: su derecha es -x, y es el ala que baja.
  const ends = b.object.children[0]?.children.map((c) => new Box3().setFromObject(c)) ?? [];
  const right = ends.reduce((a, c) => (c.min.x < a.min.x ? c : a));
  const left = ends.reduce((a, c) => (c.max.x > a.max.x ? c : a));
  expect(right.min.y).toBeLessThan(left.min.y);
  expect(left.max.x - right.min.x).toBeGreaterThan(0.6);
  b.dispose();
});
