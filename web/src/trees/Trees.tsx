import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import {
  Color,
  Group,
  InstancedMesh,
  Matrix4,
  MeshLambertMaterial,
  Quaternion,
  SRGBColorSpace,
  type Texture,
  Vector3,
} from "three";
import { inked } from "../scene/comic";
import type { HeightField } from "../scene/heightField";
import type { SceneTree } from "./edits";
import { foliage, leafTexture, puffs, random, wood } from "./model";
import { parting } from "./peek";
import { HIGHLIGHT } from "./TreeEditor";

const SHAPES = 3; // árboles distintos; girados y estirados no se nota que se repiten
const NEAR_M = 90; // más cerca, con todo el follaje
const NEAR_DRAWN_M = 25; // un bulto liso necesita muchas caras solo si se ve grande
const MAX_NEAR = 500;
const FAR_M = 260; // más lejos ocupa pocos píxeles: sin tronco y con pocas hojas
const MAX_MIDDLE = 2500;
const REFRESH_M = 6; // lo que se tiene que mover la cámara para volver a repartir; de lejos, más

const SPARE = 256; // hueco para añadir árboles sin volver a crear las mallas

interface Placed {
  id: string;
  at: Vector3;
  matrix: Matrix4;
  color: Color;
  /** Su color en el estilo dibujo. */
  ink: Color;
  shape: number;
}

const UP = new Vector3(0, 1, 0);
/** El color de la foto, pero de rotulador: más claro y vivo, y tirando a verde aunque la copa saliera en sombra. */
function marker(photo: Color) {
  const { h, s, l } = photo.getHSL({ h: 0, s: 0, l: 0 }, SRGBColorSpace);
  return new Color().setHSL(
    h + (0.27 - h) * 0.6,
    Math.min(0.5, 0.24 + s * 0.6),
    Math.min(0.56, 0.3 + l * 0.4),
    SRGBColorSpace,
  );
}

const CHOSEN = new Color(HIGHLIGHT).multiplyScalar(1.6);

function seedOf(id: string) {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return h;
}

/**
 * Coloca un árbol en el suelo, girado al azar pero siempre igual, también después de moverlo. Fuera del relieve no hay
 * dónde ponerlo.
 */
export function place(t: SceneTree, field: HeightField): Placed | null {
  const y = field.heightAt(t.x, t.z);
  if (Number.isNaN(y)) return null;
  const rnd = random(seedOf(t.id));
  const at = new Vector3(t.x, y, t.z);
  const turn = new Quaternion().setFromAxisAngle(UP, rnd() * Math.PI * 2);
  const size = new Vector3(t.radius_m, t.height_m, t.radius_m);
  return {
    id: t.id,
    at,
    matrix: new Matrix4().compose(at, turn, size),
    ink: marker(new Color(t.color)),
    color: new Color(t.color).multiplyScalar(1.6), // compensa la sombra propia del modelo
    shape: Math.floor(rnd() * SHAPES),
  };
}

function build(capacity: number, leaves: Texture, drawn: boolean) {
  const group = new Group();
  const green = drawn
    ? inked(new MeshLambertMaterial(), "puff", parting)
    : inked(new MeshLambertMaterial({ map: leaves, alphaTest: 0.4, vertexColors: true }), "leaf", parting);
  const brown = inked(new MeshLambertMaterial({ color: "#6f5a48" }));
  const shapes = Array.from({ length: SHAPES }, (_, shape) => {
    const crown = (cards: number, size: number, detail: number, few = false) =>
      drawn ? puffs(shape + 1, detail, few) : foliage(shape + 1, cards, size);
    // Podrían ser todos de la misma forma.
    const detailed = Math.min(capacity, MAX_MIDDLE);
    const near = new InstancedMesh(crown(190, 0.42, 4), green, Math.min(capacity, MAX_NEAR));
    const middle = new InstancedMesh(crown(44, 0.78, 2), green, detailed);
    const far = new InstancedMesh(crown(14, 1.15, 1, true), green, capacity);
    const trunk = new InstancedMesh(wood(shape + 1), brown, detailed);
    for (const mesh of [near, middle, far, trunk]) {
      mesh.castShadow = true;
      mesh.receiveShadow = mesh === trunk;
      mesh.frustumCulled = false; // la caja de una sola copia no dice dónde están todas
      group.add(mesh);
    }
    return { near, middle, far, trunk };
  });

  /** Reparte los árboles según lo lejos que estén, para no dibujar hojas que no se ven. Da la distancia al primero. */
  const arrange = (placed: Placed[], chosen: ReadonlySet<string>, eye: Vector3) => {
    const byDistance = placed.map((p) => ({ p, d: p.at.distanceToSquared(eye) })).sort((a, b) => a.d - b.d);
    for (const s of shapes) for (const m of Object.values(s)) m.count = 0;
    for (const [i, { p, d }] of byDistance.entries()) {
      const s = shapes[p.shape];
      if (!s) continue;
      const isNear = i < MAX_NEAR && d < (drawn ? NEAR_DRAWN_M : NEAR_M) ** 2;
      const isMiddle = i < MAX_MIDDLE && d < FAR_M ** 2;
      const crown = isNear ? s.near : isMiddle ? s.middle : s.far;
      crown.setColorAt(crown.count, chosen.has(p.id) ? CHOSEN : drawn ? p.ink : p.color);
      crown.setMatrixAt(crown.count++, p.matrix);
      if (crown !== s.far) s.trunk.setMatrixAt(s.trunk.count++, p.matrix);
    }
    for (const s of shapes) {
      for (const m of Object.values(s)) {
        for (const data of [m.instanceMatrix, m.instanceColor]) {
          if (!data) continue;
          data.clearUpdateRanges();
          data.addUpdateRange(0, m.count * data.itemSize);
          data.needsUpdate = true;
        }
      }
    }
    return Math.sqrt(byDistance[0]?.d ?? 0);
  };

  const dispose = () => {
    for (const s of shapes) {
      for (const m of Object.values(s)) {
        m.geometry.dispose();
        m.dispose();
      }
    }
    green.dispose();
    brown.dispose();
  };
  return { group, arrange, dispose };
}

interface Props {
  trees: SceneTree[];
  chosen: ReadonlySet<string>;
  field: HeightField;
  /** Con copas lisas, para el estilo dibujo. */
  drawn: boolean;
}

/** Los árboles de la parcela, cada uno con su posición, ancho, altura y color. Los elegidos se resaltan. */
export function Trees({ trees, chosen, field, drawn }: Props) {
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);
  const leaves = useMemo(leafTexture, []);
  // Al corregir uno, los demás siguen siendo los mismos objetos: no se vuelven a calcular.
  const known = useMemo(() => new WeakMap<SceneTree, Placed | null>(), [field]);
  const placed = useMemo(
    () =>
      trees.flatMap((t) => {
        let p = known.get(t);
        if (p === undefined) {
          p = place(t, field);
          known.set(t, p);
        }
        return p ? [p] : [];
      }),
    [trees, field, known],
  );
  const capacity = Math.ceil((placed.length + 1) / SPARE) * SPARE;
  const forest = useMemo(() => build(capacity, leaves, drawn), [capacity, leaves, drawn]);
  const last = useRef<{ eye: Vector3; reach: number } | null>(null);

  useEffect(() => () => leaves.dispose(), [leaves]);
  useEffect(() => () => forest.dispose(), [forest]);
  useEffect(() => {
    last.current = null;
    invalidate();
  }, [placed, chosen, forest, invalidate]);

  // El suelo solo calcula sus sombras cuando se le pide. Al arrastrar un árbol se espera a que pare.
  useEffect(() => {
    const timer = setTimeout(() => {
      gl.shadowMap.needsUpdate = true;
      invalidate();
    }, 120);
    return () => clearTimeout(timer);
  }, [placed, forest, gl, invalidate]);
  useEffect(
    () => () => {
      gl.shadowMap.needsUpdate = true;
      invalidate();
    },
    [gl, invalidate],
  );

  useFrame(({ camera }) => {
    if (last.current && last.current.eye.distanceTo(camera.position) < last.current.reach) return;
    const nearest = forest.arrange(placed, chosen, camera.position);
    last.current = { eye: camera.position.clone(), reach: Math.max(REFRESH_M, nearest * 0.25) };
  });

  return <primitive object={forest.group} />;
}
