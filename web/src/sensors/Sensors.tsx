import { useFrame, useThree } from "@react-three/fiber";
import { type RefObject, useEffect, useMemo, useRef } from "react";
import { MeshLambertMaterial, Raycaster, Vector2, Vector3 } from "three";
import type { SceneXZ } from "../geo/frame";
import type { HeightField } from "../scene/heightField";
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
  /** Etiquetas HTML con `data-post`: van encima del lienzo y aquí se ponen en su sitio. */
  tags: RefObject<HTMLDivElement | null>;
}

/** Los aparatos sobre el terreno y la posición de sus etiquetas en pantalla. */
export function Sensors({ posts, field, tags }: Props) {
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);
  const material = useMemo(() => new MeshLambertMaterial({ vertexColors: true }), []);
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
  // Las sombras solo se recalculan si cambia algo; también hay que recolocar las etiquetas.
  useEffect(() => {
    const redraw = () => {
      gl.shadowMap.needsUpdate = true;
      invalidate();
    };
    if (!standing.length) return;
    redraw();
    return redraw;
  }, [standing, gl, invalidate]);

  const v = useRef(new Vector3());
  useFrame(({ camera, size }) => {
    for (const tag of tags.current?.querySelectorAll<HTMLElement>("[data-post]") ?? []) {
      const p = standing.find((s) => s.id === tag.dataset.post);
      if (!p) {
        tag.style.visibility = "hidden";
        continue;
      }
      const top = v.current.set(p.x, p.y + HEIGHT, p.z);
      const way = top.clone().sub(camera.position);
      const distance = way.length();
      const wall = field.hit({ from: camera.position, way: way.divideScalar(distance) }, 4);
      top.project(camera);
      tag.style.visibility = top.z < 1 ? "visible" : "hidden";
      tag.style.transform = `translate(${((top.x + 1) / 2) * size.width}px, ${((1 - top.y) / 2) * size.height}px)`;
      // Detrás de una loma se ve apagado, para que no parezca que está delante.
      tag.classList.toggle("is-behind", wall !== null && wall < distance - 2);
    }
  });

  return standing.map((p) => (
    <mesh
      key={p.id}
      geometry={shapes.get(p.kind)}
      material={material}
      position={[p.x, p.y, p.z]}
      castShadow
    />
  ));
}

const SLOP = 8; // píxeles que se perdonan en un toque
const TAP_MS = 700;

/** Avisa de los toques en el suelo. Arrastrar sigue moviendo la cámara. */
export function GroundTap({ field, onTap }: { field: HeightField; onTap: (at: SceneXZ) => void }) {
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera);
  const now = useRef(onTap);
  now.current = onTap;

  useEffect(() => {
    const canvas = gl.domElement;
    const ray = new Raycaster();
    const down = new Map<number, PointerEvent>();
    let several = false;
    const onDown = (e: PointerEvent) => {
      if (!down.size) several = false;
      down.set(e.pointerId, e);
      if (down.size > 1) several = true;
    };
    const onUp = (e: PointerEvent) => {
      const start = down.get(e.pointerId);
      down.delete(e.pointerId);
      if (!start || several || start.button !== 0 || e.timeStamp - start.timeStamp > TAP_MS) return;
      if (Math.hypot(e.clientX - start.clientX, e.clientY - start.clientY) > SLOP) return;
      const b = canvas.getBoundingClientRect();
      const at = new Vector2(((e.clientX - b.x) / b.width) * 2 - 1, 1 - ((e.clientY - b.y) / b.height) * 2);
      ray.setFromCamera(at, camera);
      const { origin, direction } = ray.ray;
      const t = field.hit({ from: origin, way: direction });
      if (t !== null) now.current([origin.x + direction.x * t, origin.z + direction.z * t]);
    };
    const onCancel = (e: PointerEvent) => down.delete(e.pointerId);
    canvas.addEventListener("pointerdown", onDown);
    addEventListener("pointerup", onUp);
    addEventListener("pointercancel", onCancel);
    return () => {
      canvas.removeEventListener("pointerdown", onDown);
      removeEventListener("pointerup", onUp);
      removeEventListener("pointercancel", onCancel);
    };
  }, [gl, camera, field]);
  return null;
}
