import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  Group,
  InstancedMesh,
  type Material,
  Matrix4,
  Mesh,
  ShapeUtils,
  Vector2,
} from "three";
import type { SceneXZ } from "../geo/frame";
import type { HeightField } from "../scene/heightField";
import { join, paint } from "../scene/parts";
import type { Fence, Hut, Item, Pond, Road } from "./api";
import { type Kit, MESH_REPEAT, ROAD_REPEAT } from "./kit";
import { along, curve, outward, roundRing } from "./shape";

type XYZ = [x: number, y: number, z: number];
type Ground = (x: number, z: number) => number;

/** Superficie entre líneas con el mismo número de puntos. Mira hacia «de una línea a otra» × «a lo largo». */
function sheet(lines: XYZ[][], color?: string, uv?: (line: number, i: number) => [number, number]) {
  const n = lines[0]?.length ?? 0;
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(lines.flat(2)), 3));
  if (uv) {
    const at = lines.flatMap((l, r) => l.flatMap((_, i) => uv(r, i)));
    g.setAttribute("uv", new BufferAttribute(new Float32Array(at), 2));
  }
  const index: number[] = [];
  for (let r = 0; r + 1 < lines.length; r++)
    for (let i = 0; i + 1 < n; i++) {
      const [a, b] = [r * n + i, (r + 1) * n + i];
      index.push(a, b, a + 1, a + 1, b, b + 1);
    }
  g.setIndex(index);
  g.computeVertexNormals();
  return color ? paint(g, color) : g;
}

function mesh(g: BufferGeometry, m: Material, shadow = true) {
  const o = new Mesh(g, m);
  o.castShadow = shadow;
  o.receiveShadow = true;
  return o;
}

function road(r: Road, ground: Ground, kit: Kit) {
  const line = curve(r.points, Math.max(0.6, r.points.length / 40));
  const across = Math.max(4, Math.ceil(r.width_m / 0.8));
  let run = 0;
  const runs = line.map((p, i) => {
    const q = line[i - 1] ?? p;
    run += Math.hypot(p[0] - q[0], p[1] - q[1]);
    return run;
  });
  const lines = Array.from({ length: across + 1 }, (_, k) =>
    line.map((p, i): XYZ => {
      const [a, b] = [line[i - 1] ?? p, line[i + 1] ?? p];
      const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const side = (k / across - 0.5) * r.width_m;
      const [x, z] = [p[0] - ((b[1] - a[1]) / d) * side, p[1] + ((b[0] - a[0]) / d) * side];
      return [x, ground(x, z) + 0.05, z];
    }),
  );
  const g = sheet(lines, undefined, (k, i) => [k / across, (runs[i] as number) / ROAD_REPEAT]);
  return [mesh(g, kit.camino[r.surface], false)];
}

const FREEBOARD = 0.4; // del agua al borde

/** Contorno de una balsa, altura de su borde y lo que sobresale hacia fuera hasta tocar el suelo. */
export function basin(p: Pond, ground: Ground) {
  const earth = p.edge === "lamina";
  const corners = roundRing(p.points, earth ? 2.5 : 0.15);
  const closed = along([...corners, corners[0] as SceneXZ], 1.5);
  const ring = closed.slice(0, -1);
  const out = outward(ring);

  // El suelo más alto del borde y de dentro: el agua tiene que quedar por encima de todo él.
  const flat = ring.map(([x, z]) => new Vector2(x, z));
  const faces = ShapeUtils.triangulateShape(flat, []);
  let top = Math.max(...ring.map(([x, z]) => ground(x, z)));
  for (const [a, b, c] of faces as [number, number, number][]) {
    const [u, v, w] = [ring[a], ring[b], ring[c]] as [SceneXZ, SceneXZ, SceneXZ];
    const n = Math.min(12, Math.ceil(Math.hypot(v[0] - u[0], v[1] - u[1], w[0] - u[0], w[1] - u[1]) / 2));
    for (let i = 0; i <= n; i++)
      for (let j = 0; i + j <= n; j++) {
        const [s, t] = [i / n, j / n];
        top = Math.max(
          top,
          ground(u[0] + (v[0] - u[0]) * s + (w[0] - u[0]) * t, u[1] + (v[1] - u[1]) * s + (w[1] - u[1]) * t),
        );
      }
  }
  const rim = top + p.height_m;
  // Con lámina, coronación de 1,2 m y talud de tierra; de hormigón, el grueso del muro.
  const reach = ring.map((q, i) => {
    if (!earth) return 0.3;
    const n = out[i] as SceneXZ;
    let d = 1.2;
    while (d < 14 && rim - (d - 1.2) / 1.5 > ground(q[0] + n[0] * d, q[1] + n[1] * d)) d += 0.4;
    return d;
  });
  return { earth, ring, out, faces, rim, reach };
}

function pond(p: Pond, ground: Ground, kit: Kit) {
  const { earth, ring, out, faces, rim, reach } = basin(p, ground);
  /** Línea paralela al borde, a `d` metros hacia fuera. */
  const at = (d: number | ((i: number) => number), y: (x: number, z: number, i: number) => number) => {
    const line = ring.map((q, i): XYZ => {
      const k = typeof d === "number" ? d : d(i);
      const [x, z] = [q[0] + (out[i] as SceneXZ)[0] * k, q[1] + (out[i] as SceneXZ)[1] * k];
      return [x, y(x, z, i), z];
    });
    return [...line, line[0] as XYZ];
  };
  const water = rim - FREEBOARD;
  const level = (y: number) => () => y;

  // De fuera adentro, para que las caras miren hacia arriba y hacia fuera: si no, se darían sombra a sí mismas.
  const band = (lines: XYZ[][], color: string) => sheet(lines.toReversed(), color);
  const parts: BufferGeometry[] = [];
  if (earth) {
    // Lámina negra por dentro, coronación de 1,2 m y talud de tierra hasta el suelo.
    const slope = (k: number) =>
      at(
        (i) => 1.2 + ((reach[i] as number) - 1.2) * k,
        (_x, _z, i) => rim - (((reach[i] as number) - 1.2) * k) / 1.5,
      );
    parts.push(
      band([at(-0.5, level(water - 0.1)), at(0, level(rim)), at(0.25, level(rim + 0.02))], "#2b2e31"),
      band([at(0.25, level(rim + 0.01)), at(1.2, level(rim))], "#b5a68c"),
      band(
        [
          slope(0),
          slope(0.33),
          slope(0.66),
          slope(1),
          at(
            (i) => reach[i] as number,
            (x, z) => ground(x, z) - 0.5,
          ),
        ],
        "#a08d70",
      ),
    );
  } else {
    parts.push(
      band([at(0, level(water - 0.1)), at(0, level(rim))], "#8f8d86"),
      band([at(0, level(rim)), at(0.3, level(rim))], "#c9c6bd"),
      band([at(0.3, level(rim)), at(0.3, (x, z) => Math.min(ground(x, z), rim) - 0.6)], "#b4b1a8"),
    );
  }
  const surface = new BufferGeometry();
  surface.setAttribute(
    "position",
    new BufferAttribute(new Float32Array(at(earth ? -0.35 : 0, level(water)).flat()), 3),
  );
  surface.setIndex(faces.flat());
  surface.setAttribute(
    "normal",
    new BufferAttribute(
      new Float32Array((ring.length + 1) * 3).map((_, i) => +(i % 3 === 1)),
      3,
    ),
  );
  // Que la cara de arriba sea la de delante: el material se ve por las dos y da la vuelta a la de detrás.
  const [a, b, c] = (faces[0] ?? [0, 1, 2]).map((i) => ring[i] as SceneXZ) as [SceneXZ, SceneXZ, SceneXZ];
  if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0)
    surface.setIndex(faces.flat().reverse());
  return [mesh(join(parts), kit.solid), mesh(surface, kit.water, false)];
}

const WALL = "#e6e0d2";
const tones = ["#a8623f", "#b06c48", "#9c5838", "#b57551"].map((c) => new Color(c));

/** Faldón de teja o chapa: `a` y `b` son los extremos del alero y `up`, lo que sube hasta la cumbrera. */
function cover(a: XYZ, b: XYZ, up: XYZ, tiles: boolean) {
  const long = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const rise = Math.hypot(...up);
  const waves = Math.min(150, Math.max(2, Math.round(long / (tiles ? 0.24 : 0.2))));
  const rows = tiles ? Math.min(30, Math.max(1, Math.round(rise / 0.42))) : 1;
  const deep = tiles ? 0.05 : 0.025;
  const point = (s: number, t: number, lift: number): XYZ => [
    a[0] + (b[0] - a[0]) * s + up[0] * t,
    a[1] + (b[1] - a[1]) * s + up[1] * t + lift,
    a[2] + (b[2] - a[2]) * s + up[2] * t,
  ];
  return Array.from({ length: rows }, (_, r) => {
    const n = waves * 6;
    const line = (t: number, over: number) =>
      Array.from({ length: n + 1 }, (_, i) =>
        point(i / n, t, over + deep * Math.abs(Math.cos((i / 6) * Math.PI))),
      );
    // Cada hilada monta un poco sobre la de abajo.
    const g = sheet([line(r / rows, tiles ? 0.05 : 0.03), line((r + 1) / rows, 0.03)], "#949e9f");
    if (tiles) {
      const color = g.getAttribute("color");
      for (let v = 0; v < color.count; v++) {
        const wave = Math.floor(v / 36);
        const c = tones[(wave * 7 + r * 5 + ((wave * r) % 3)) % tones.length] as Color;
        color.setXYZ(v, c.r, c.g, c.b);
      }
    }
    return g;
  });
}

function hut(h: Hut, ground: Ground, kit: Kit) {
  const { width_m: w, length_m: l, height_m: high } = h;
  const turn = (h.angle_deg * Math.PI) / 180;
  const box = (sx: number, sy: number, sz: number, x: number, y: number, z: number, color: string) =>
    paint(new BoxGeometry(sx, sy, sz).translate(x, y, z), color);

  let [low, top] = [Infinity, -Infinity];
  for (const u of [-0.5, 0, 0.5])
    for (const v of [-0.5, 0, 0.5]) {
      const [lx, lz] = [u * w, v * l];
      const y = ground(
        h.x + lx * Math.cos(turn) + lz * Math.sin(turn),
        h.z - lx * Math.sin(turn) + lz * Math.cos(turn),
      );
      low = Math.min(low, y);
      top = Math.max(top, y);
    }
  // Suelo de la caseta a ras del punto más alto; por abajo, el zócalo llega hasta el más bajo.
  const depth = top - low + 0.4;
  const parts = [
    box(w, high, l, 0, high / 2, 0, WALL),
    box(w + 0.08, depth + 0.25, l + 0.08, 0, 0.25 - (depth + 0.25) / 2, 0, "#a59d90"),
  ];

  // Puerta en el lado corto del sur; en una nave, portón.
  const gate = w >= 5;
  const door = gate ? Math.min(3, w * 0.5) : Math.min(0.95, w * 0.45);
  const tall = Math.min(gate ? 2.8 : 2.05, high - 0.25);
  const front = l / 2;
  parts.push(
    box(door + 0.16, tall + 0.08, 0.05, 0, (tall + 0.08) / 2, front + 0.02, "#8b8577"),
    box(door, tall, 0.06, 0, tall / 2, front + 0.04, "#4f6152"),
  );
  if (gate) parts.push(box(0.03, tall, 0.02, 0, tall / 2, front + 0.075, "#38463b"));
  else parts.push(box(0.03, 0.14, 0.05, door * 0.36, tall * 0.5, front + 0.085, "#c9ccc6"));

  // Ventanas en los lados largos.
  const count = l < 3 ? 0 : Math.max(1, Math.round(l / 4));
  const sill = Math.min(1.5, high - 0.75);
  for (let i = 0; i < count; i++)
    for (const side of [-1, 1]) {
      const z = ((i + 0.5) / count - 0.5) * l;
      parts.push(
        box(0.06, 0.72, 0.92, (side * w) / 2, sill, z, "#f4f2ec"),
        box(0.08, 0.6, 0.8, (side * w) / 2, sill, z, "#35424c"),
        box(0.1, 0.6, 0.03, (side * w) / 2, sill, z, "#f4f2ec"),
        box(0.14, 0.05, 1.02, (side * w) / 2 + side * 0.02, sill - 0.38, z, "#a59d90"),
      );
    }

  const eave = 0.3;
  if (h.roof === "plana") {
    parts.push(
      box(w + 0.16, 0.16, l + 0.16, 0, high + 0.08, 0, "#cfc9bb"),
      box(w - 0.3, 0.02, l - 0.3, 0, high + 0.17, 0, "#98938a"),
    );
    for (const s of [-1, 1])
      parts.push(
        box(0.16, 0.22, l + 0.16, s * (w / 2), high + 0.26, 0, "#d9d3c5"),
        box(w + 0.16, 0.22, 0.16, 0, high + 0.26, s * (l / 2), "#d9d3c5"),
      );
  } else {
    const tiles = h.roof === "teja";
    const pitch = tiles ? 0.36 : 0.16;
    // Teja, a dos aguas; chapa, a una.
    const span = tiles ? w / 2 : w;
    const peak = high + span * pitch;
    const end = l / 2 + eave;
    for (const s of tiles ? [-1, 1] : [1]) {
      const [x0, x1] = [s * (w / 2 + eave), tiles ? 0 : -w / 2 - eave];
      const [y0, y1] = [high - eave * pitch, tiles ? peak : peak + eave * pitch];
      const under = (y: number): XYZ[][] => [
        [
          [x0, y0 + y, -end],
          [x0, y0 + y, end],
        ],
        [
          [x1, y1 + y, -end],
          [x1, y1 + y, end],
        ],
      ];
      parts.push(
        ...cover([x0, y0 + 0.08, -s * end], [x0, y0 + 0.08, s * end], [x1 - x0, y1 - y0, 0], tiles),
        sheet(under(0), "#8a7a66"),
        sheet(
          [
            [
              [x0, y0, -end],
              [x0, y0, end],
            ],
            [
              [x0, y0 + 0.11, -end],
              [x0, y0 + 0.11, end],
            ],
          ],
          "#8a7a66",
        ),
      );
      for (const z of [-end, end])
        parts.push(
          sheet(
            [
              [
                [x0, y0, z],
                [x1, y1, z],
              ],
              [
                [x0, y0 + 0.1, z],
                [x1, y1 + 0.1, z],
              ],
            ],
            "#8a7a66",
          ),
        );
    }
    // Hastiales: lo que queda de pared entre el muro y el tejado.
    for (const side of [-1, 1]) {
      const z = (side * l) / 2;
      const low: XYZ = [(-side * w) / 2, high, z];
      const far: XYZ = [(side * w) / 2, high, z];
      const apex: XYZ = [tiles ? 0 : -w / 2, peak, z];
      parts.push(
        sheet(
          [
            [low, apex],
            [far, apex],
          ],
          WALL,
        ),
      );
    }
    if (tiles) {
      parts.push(
        paint(
          new CylinderGeometry(0.11, 0.11, l + eave * 2, 10).rotateX(Math.PI / 2).translate(0, peak + 0.1, 0),
          "#a05c3b",
        ),
      );
    } else
      parts.push(
        sheet(
          [
            [
              [-w / 2, high, l / 2],
              [-w / 2, high, -l / 2],
            ],
            [
              [-w / 2, peak, l / 2],
              [-w / 2, peak, -l / 2],
            ],
          ],
          WALL,
        ),
      );
  }

  const house = mesh(join(parts), kit.solid);
  house.position.set(h.x, top, h.z);
  house.rotation.y = turn;
  return [house];
}

const SPACING = 2.5; // metros entre postes

function fence(f: Fence, ground: Ground, kit: Kit) {
  const path = f.closed ? [...f.points, f.points[0] as SceneXZ] : f.points;
  const posts = along(path, SPACING).map(([x, z]): XYZ => [x, ground(x, z), z]);
  let run = 0;
  const runs = posts.map((p, i) => {
    const q = posts[i - 1] ?? p;
    run += Math.hypot(p[0] - q[0], p[2] - q[2]);
    return run / MESH_REPEAT;
  });
  const lift = (by: number) => posts.map(([x, y, z]): XYZ => [x, y + by, z]);
  const net = sheet([lift(0.03), lift(f.height_m)], undefined, (k, i) => [
    runs[i] as number,
    (k * f.height_m) / MESH_REPEAT,
  ]);

  const wires = [0.05, f.height_m / 2, f.height_m - 0.02].map((y) =>
    sheet([lift(y), lift(y + 0.02)], "#c3cbc6"),
  );
  const post = new CylinderGeometry(0.04, 0.04, f.height_m + 0.55, 10).translate(0, f.height_m / 2 - 0.2, 0);
  const all = new InstancedMesh(paint(post, "#c3cbc6"), kit.solid, posts.length);
  const m = new Matrix4();
  posts.forEach((p, i) => {
    all.setMatrixAt(i, m.makeTranslation(...p));
  });
  all.castShadow = true;
  return [mesh(net, kit.mesh, false), mesh(join(wires), kit.solid, false), all];
}

/** El elemento, con las alturas del terreno. `userData.item` lleva su identificador. */
export function build(item: Item, field: HeightField, kit: Kit): Group {
  const ground: Ground = (x, z) => {
    const y = field.heightAt(...field.clamp(x, z));
    return Number.isNaN(y) ? field.lowest : y; // un hueco en el relieve
  };
  const group = new Group();
  group.userData.item = item.id;
  switch (item.kind) {
    case "camino":
      group.add(...road(item, ground, kit));
      break;
    case "balsa":
      group.add(...pond(item, ground, kit));
      break;
    case "caseta":
      group.add(...hut(item, ground, kit));
      break;
    case "valla":
      group.add(...fence(item, ground, kit));
      break;
    case "bancal": // es el propio terreno: `scene/terraces.ts`
  }
  return group;
}

export function discard(group: Group) {
  for (const o of group.children) {
    if (o instanceof Mesh) o.geometry.dispose();
    if (o instanceof InstancedMesh) o.dispose();
  }
}
