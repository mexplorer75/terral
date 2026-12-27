import { useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import { MeshLambertMaterial, Object3D, type Texture } from "three";
import { Line2 } from "three/addons/lines/Line2.js";
import { LineGeometry } from "three/addons/lines/LineGeometry.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import { stoneWall } from "../farm/kit";
import type { SceneXZ } from "../geo/frame";
import { inked } from "./comic";
import { drape, surface, terraces, walls } from "./geometry";
import { grain } from "./grain";
import type { HeightField } from "./heightField";
import { patches, type Sketch } from "./sketch";
import { SUN } from "./sun";

function boundary(field: HeightField, ring: SceneXZ[]) {
  const geometry = new LineGeometry();
  geometry.setPositions(drape(field, ring, 0.3));
  // La misma línea que en el mapa: azul con filo blanco.
  const lines = (
    [
      ["#ffffff", 6, 1],
      ["#2438d6", 3, 2],
    ] as const
  ).map(([color, linewidth, order]) => {
    const line = new Line2(geometry, new LineMaterial({ color, linewidth }));
    line.renderOrder = order;
    // La blanca no escribe profundidad, para que la azul se pinte siempre encima.
    line.material.depthWrite = false;
    return line;
  });
  return { geometry, lines };
}

interface Props {
  field: HeightField;
  ring: SceneXZ[];
  photo: Texture | null;
  /** Con él, el suelo es un dibujo. */
  sketch: Sketch | null;
}

/** El terreno como un bloque de tierra con la foto encima, la linde de la parcela y el sol que lo ilumina. */
export function Ground({ field, ring, photo, sketch }: Props) {
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);

  const size = Math.hypot(field.east - field.grid.x0, field.south - field.grid.z0);
  const base = field.lowest - Math.max(8, size * 0.04);
  const top = useMemo(() => surface(field), [field]);
  const steps = useMemo(() => terraces(field, top), [field, top]);
  const stone = useMemo(() => (steps ? stoneWall() : null), [steps !== null]);
  const sides = useMemo(() => walls(field, base), [field, base]);
  const edge = useMemo(() => boundary(field, ring), [field, ring]);

  const cover = useMemo(() => {
    if (sketch) return inked(new MeshLambertMaterial({ map: sketch.texture }), "sketch", patches(sketch));
    const color = photo ? "#ffffff" : "#b7a78c";
    return inked(new MeshLambertMaterial({ map: photo, color }), "ground", grain);
  }, [photo, sketch]);
  const earth = useMemo(() => inked(new MeshLambertMaterial({ vertexColors: true })), []);
  useEffect(() => {
    invalidate();
    return () => cover.dispose();
  }, [cover, invalidate]);
  // Tierra vista, como el talud de las balsas.
  const bank = useMemo(() => inked(new MeshLambertMaterial({ color: "#a08d70" }), "ground", grain), []);
  useEffect(
    () => () => {
      earth.dispose();
      bank.dispose();
    },
    [earth, bank],
  );
  useEffect(
    () => () => {
      stone?.map?.dispose();
      stone?.dispose();
    },
    [stone],
  );

  useEffect(
    () => () => {
      top.dispose();
      for (const g of steps ?? []) g.dispose();
      sides.dispose();
      edge.geometry.dispose();
      for (const l of edge.lines) l.material.dispose();
    },
    [top, steps, sides, edge],
  );

  // Nada se mueve: las sombras se calculan una vez por terreno y no en cada fotograma.
  useEffect(() => {
    const redraw = () => {
      gl.shadowMap.needsUpdate = true;
      invalidate();
    };
    gl.shadowMap.autoUpdate = false;
    redraw();
    // Los móviles quitan la gráfica a las páginas en segundo plano; al devolverla hay que volver a pintar.
    const canvas = gl.domElement;
    canvas.addEventListener("webglcontextrestored", redraw);
    return () => canvas.removeEventListener("webglcontextrestored", redraw);
  }, [gl, invalidate, top]);

  const center = [
    (field.grid.x0 + field.east) / 2,
    (field.lowest + field.highest) / 2,
    (field.grid.z0 + field.south) / 2,
  ] as const;
  const reach = Math.hypot(size, field.highest - base) / 2;
  // La luz apunta a este objeto, que tiene que estar en la escena.
  const target = useMemo(() => new Object3D(), []);

  return (
    <>
      <hemisphereLight args={["#dbe7ff", "#b8a68f", 2]} />
      <directionalLight
        key={reach}
        color="#fff3e0"
        intensity={2.1}
        position={[
          center[0] + SUN.x * reach * 2,
          center[1] + SUN.y * reach * 2,
          center[2] + SUN.z * reach * 2,
        ]}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-reach}
        shadow-camera-right={reach}
        shadow-camera-top={reach}
        shadow-camera-bottom={-reach}
        shadow-camera-near={reach * 0.5}
        shadow-camera-far={reach * 3.5}
        shadow-normalBias={1}
        target={target}
      />
      <primitive object={target} position={center} />
      <mesh geometry={top} material={cover} castShadow receiveShadow />
      {steps && stone && (
        <>
          <mesh geometry={steps[0]} material={cover} castShadow receiveShadow />
          <mesh geometry={steps[1]} material={bank} castShadow receiveShadow />
          <mesh geometry={steps[2]} material={stone} castShadow receiveShadow />
        </>
      )}
      <mesh geometry={sides} material={earth} />
      {edge.lines.map((l) => (
        <primitive key={l.uuid} object={l} />
      ))}
    </>
  );
}
