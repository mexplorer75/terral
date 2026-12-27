import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import {
  Color,
  Group,
  InstancedMesh,
  Matrix4,
  MeshLambertMaterial,
  Quaternion,
  type Texture,
  Vector3,
} from "three";
import type { HeightField } from "../scene/heightField";
import type { Tree } from "./api";
import { foliage, leafTexture, random, wood } from "./model";

const SHAPES = 3; // árboles distintos; girados y estirados no se nota que se repiten
const NEAR_M = 90; // más cerca, con todo el follaje
const MAX_NEAR = 500;
const FAR_M = 260; // más lejos ocupa pocos píxeles: sin tronco y con pocas hojas
const MAX_MIDDLE = 2500;
const REFRESH_M = 6; // lo que se tiene que mover la cámara para volver a repartir; de lejos, más

interface Placed {
  at: Vector3;
  matrix: Matrix4;
  color: Color;
  shape: number;
}

/** Coloca cada árbol en el suelo, girado al azar pero siempre igual. Fuera del relieve no hay dónde ponerlo. */
export function place(trees: Tree[], field: HeightField): Placed[] {
  const up = new Vector3(0, 1, 0);
  return trees.flatMap((t) => {
    const y = field.heightAt(t.x, t.z);
    if (Number.isNaN(y)) return [];
    const rnd = random(Math.round(t.x * 100) * 73856093 + Math.round(t.z * 100) * 19349663);
    const at = new Vector3(t.x, y, t.z);
    const turn = new Quaternion().setFromAxisAngle(up, rnd() * Math.PI * 2);
    const size = new Vector3(t.radius_m, t.height_m, t.radius_m);
    return [
      {
        at,
        matrix: new Matrix4().compose(at, turn, size),
        color: new Color(t.color).multiplyScalar(1.6), // compensa la sombra propia del modelo
        shape: Math.floor(rnd() * SHAPES),
      },
    ];
  });
}

function build(placed: Placed[], leaves: Texture) {
  const group = new Group();
  const green = new MeshLambertMaterial({ map: leaves, alphaTest: 0.4, vertexColors: true });
  const brown = new MeshLambertMaterial({ color: "#6f5a48" });
  const shapes = Array.from({ length: SHAPES }, (_, shape) => {
    const n = Math.max(1, placed.filter((p) => p.shape === shape).length);
    const near = new InstancedMesh(foliage(shape + 1, 190, 0.42), green, n);
    const middle = new InstancedMesh(foliage(shape + 1, 44, 0.78), green, n);
    const far = new InstancedMesh(foliage(shape + 1, 14, 1.15), green, n);
    const trunk = new InstancedMesh(wood(shape + 1), brown, n);
    for (const mesh of [near, middle, far, trunk]) {
      mesh.castShadow = true;
      mesh.receiveShadow = mesh === trunk;
      mesh.frustumCulled = false; // la caja de una sola copia no dice dónde están todas
      group.add(mesh);
    }
    return { near, middle, far, trunk };
  });

  /** Reparte los árboles según lo lejos que estén, para no dibujar hojas que no se ven. Da la distancia al primero. */
  const arrange = (eye: Vector3) => {
    const byDistance = placed.map((p) => ({ p, d: p.at.distanceToSquared(eye) })).sort((a, b) => a.d - b.d);
    for (const s of shapes) for (const m of Object.values(s)) m.count = 0;
    for (const [i, { p, d }] of byDistance.entries()) {
      const s = shapes[p.shape];
      if (!s) continue;
      const isNear = i < MAX_NEAR && d < NEAR_M ** 2;
      const isMiddle = i < MAX_MIDDLE && d < FAR_M ** 2;
      const crown = isNear ? s.near : isMiddle ? s.middle : s.far;
      crown.setColorAt(crown.count, p.color);
      crown.setMatrixAt(crown.count++, p.matrix);
      if (crown !== s.far) s.trunk.setMatrixAt(s.trunk.count++, p.matrix);
    }
    for (const s of shapes) {
      for (const m of Object.values(s)) {
        m.instanceMatrix.needsUpdate = true;
        if (m.instanceColor) m.instanceColor.needsUpdate = true;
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

/** Los árboles de la parcela, cada uno con la posición, el ancho, la altura y el color que se le han medido. */
export function Trees({ trees, field }: { trees: Tree[]; field: HeightField }) {
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);
  const leaves = useMemo(leafTexture, []);
  const forest = useMemo(() => build(place(trees, field), leaves), [trees, field, leaves]);
  const last = useRef<{ eye: Vector3; reach: number } | null>(null);

  useEffect(() => () => leaves.dispose(), [leaves]);
  useEffect(() => {
    last.current = null;
    invalidate();
    // El suelo solo calcula sus sombras cuando cambia algo: al poner y al quitar árboles.
    const redraw = () => {
      gl.shadowMap.needsUpdate = true;
      invalidate();
    };
    redraw();
    return () => {
      forest.dispose();
      redraw();
    };
  }, [forest, gl, invalidate]);

  useFrame(({ camera }) => {
    if (last.current && last.current.eye.distanceTo(camera.position) < last.current.reach) return;
    if (!last.current) gl.shadowMap.needsUpdate = true;
    const nearest = forest.arrange(camera.position);
    last.current = { eye: camera.position.clone(), reach: Math.max(REFRESH_M, nearest * 0.25) };
  });

  return <primitive object={forest.group} />;
}
