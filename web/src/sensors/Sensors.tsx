import { useThree } from "@react-three/fiber";
import { type RefObject, useEffect, useMemo } from "react";
import { MeshLambertMaterial } from "three";
import { inked } from "../scene/comic";
import type { HeightField } from "../scene/heightField";
import { Pins } from "../scene/Pins";
import { HEIGHT, station } from "./model";

export interface Post {
  id: string;
  kind: string;
  x: number;
  z: number;
}

interface Props {
  posts: Post[];
  field: HeightField;
  /** Donde están las etiquetas. */
  layer: RefObject<HTMLDivElement | null>;
}

/** Los aparatos sobre el terreno y sus etiquetas. */
export function Sensors({ posts, field, layer }: Props) {
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);
  const material = useMemo(() => inked(new MeshLambertMaterial({ vertexColors: true })), []);
  const kinds = [...new Set(posts.map((p) => p.kind))].sort().join();
  const shapes = useMemo(
    () =>
      new Map(
        kinds
          .split(",")
          .filter(Boolean)
          .map((k) => [k, station(k)]),
      ),
    [kinds],
  );
  useEffect(() => () => material.dispose(), [material]);
  useEffect(
    () => () => {
      for (const g of shapes.values()) g.dispose();
    },
    [shapes],
  );

  const standing = useMemo(
    () =>
      posts
        .map((p) => ({ ...p, y: field.heightAt(...field.clamp(p.x, p.z)) }))
        .filter((p) => !Number.isNaN(p.y)),
    [posts, field],
  );
  const pins = useMemo(() => standing.map((p) => ({ ...p, y: p.y + HEIGHT })), [standing]);
  // Las sombras solo se recalculan si cambia algo.
  useEffect(() => {
    const redraw = () => {
      gl.shadowMap.needsUpdate = true;
      invalidate();
    };
    if (!standing.length) return;
    redraw();
    return redraw;
  }, [standing, gl, invalidate]);

  return (
    <>
      <Pins pins={pins} field={field} layer={layer} />
      {standing.map((p) => (
        <mesh
          key={p.id}
          geometry={shapes.get(p.kind)}
          material={material}
          position={[p.x, p.y, p.z]}
          castShadow
        />
      ))}
    </>
  );
}
