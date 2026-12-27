import { useThree } from "@react-three/fiber";
import { type RefObject, useEffect, useMemo, useRef } from "react";
import { MathUtils, type PerspectiveCamera, Raycaster, Vector2, Vector3 } from "three";
import { Line2 } from "three/addons/lines/Line2.js";
import { LineGeometry } from "three/addons/lines/LineGeometry.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import type { SceneXZ } from "../geo/frame";
import { drape } from "../scene/geometry";
import type { HeightField } from "../scene/heightField";
import type { SceneTree } from "./edits";
import { CROWN, crownHit, type Line, pick } from "./pick";

export type Tool = "elegir" | "añadir" | "zona";
export const HIGHLIGHT = "#ffa62b";

interface Props {
  trees: SceneTree[];
  field: HeightField;
  tool: Tool;
  selected: SceneTree[];
  /** Recuadro que se dibuja al marcar una zona. */
  band: RefObject<HTMLDivElement | null>;
  onSelect: (trees: SceneTree[]) => void;
  onAdd: (x: number, z: number) => void;
  /** `gesture` es el mismo durante todo un arrastre. */
  onMove: (tree: SceneTree, x: number, z: number, gesture: string) => void;
}

type Gesture =
  | { kind: "tap" }
  | { kind: "zone" }
  | { kind: "drag"; tree: SceneTree; base: Vector2; name: string }
  | { kind: "none" }; // lo lleva la cámara

const SLOP = { mouse: 5, touch: 12 }; // píxeles que se perdonan en un toque
const REACH = { mouse: 8, touch: 20 }; // margen para acertar con un árbol pequeño
const TAP_MS = 700;

/** Traduce ratón y dedo a gestos sobre los árboles. Lo que no es suyo se lo deja a la cámara. */
export function TreeEditor(props: Props) {
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const now = useRef(props);
  now.current = props;

  useEffect(() => {
    const canvas = gl.domElement;
    // En el padre y antes que nadie: así se puede evitar que el gesto llegue también a la cámara.
    const root = canvas.parentElement ?? canvas;
    const ray = new Raycaster();
    const down = new Set<number>();
    let gesture: Gesture = { kind: "none" };
    const first = { id: -1, x: 0, y: 0, time: 0, moved: false };
    let drags = 0;

    const box = () => canvas.getBoundingClientRect();
    const lineAt = (x: number, y: number): Line => {
      const b = box();
      ray.setFromCamera(new Vector2(((x - b.x) / b.width) * 2 - 1, 1 - ((y - b.y) / b.height) * 2), camera);
      return { from: ray.ray.origin.clone(), way: ray.ray.direction.clone() };
    };
    const onScreen = (p: Vector3) => {
      const b = box();
      const v = p.project(camera);
      return { x: b.x + ((v.x + 1) / 2) * b.width, y: b.y + ((1 - v.y) / 2) * b.height, ahead: v.z < 1 };
    };
    const kindOf = (e: PointerEvent) => (e.pointerType === "touch" ? "touch" : "mouse");
    const slack = (e: PointerEvent) =>
      (REACH[kindOf(e)] * MathUtils.degToRad(camera.fov)) / canvas.clientHeight;

    const groundAt = (x: number, y: number): SceneXZ | null => {
      const line = lineAt(x, y);
      const t = now.current.field.hit(line);
      return t === null ? null : [line.from.x + line.way.x * t, line.from.z + line.way.z * t];
    };

    const showBand = (e: PointerEvent | null) => {
      const div = now.current.band.current;
      if (!div) return;
      div.hidden = !e;
      if (!e) return;
      const b = box();
      div.style.left = `${Math.min(first.x, e.clientX) - b.x}px`;
      div.style.top = `${Math.min(first.y, e.clientY) - b.y}px`;
      div.style.width = `${Math.abs(e.clientX - first.x)}px`;
      div.style.height = `${Math.abs(e.clientY - first.y)}px`;
    };

    const within = (e: PointerEvent) => {
      const { trees, field } = now.current;
      const [left, right] = [Math.min(first.x, e.clientX), Math.max(first.x, e.clientX)];
      const [top, bottom] = [Math.min(first.y, e.clientY), Math.max(first.y, e.clientY)];
      return trees.filter((t) => {
        const crown = new Vector3(t.x, field.heightAt(t.x, t.z) + t.height_m * CROWN, t.z);
        const way = crown.clone().sub(camera.position);
        const s = onScreen(crown);
        if (!s.ahead || s.x < left || s.x > right || s.y < top || s.y > bottom) return false;
        // Lo que tapa una loma no se ve marcado: se deja fuera.
        const distance = way.length();
        const wall = field.hit({ from: camera.position, way: way.divideScalar(distance) }, 4);
        return wall === null || wall > distance - t.radius_m - 1;
      });
    };

    const end = (e: PointerEvent | null) => {
      const g = gesture;
      gesture = { kind: "none" };
      showBand(null);
      if (!e) return;
      const { tool, trees, field, onSelect, onAdd } = now.current;
      if (g.kind === "zone") return onSelect(first.moved ? within(e) : []);
      // Tocar junto al árbol elegido sin arrastrar es un toque como otro cualquiera.
      if (g.kind === "none" || first.moved || e.timeStamp - first.time > TAP_MS) return;
      // Al añadir hay que tocar de lleno un árbol para elegirlo: si no, no se podría poner otro al lado.
      const tree = pick(lineAt(e.clientX, e.clientY), trees, field, tool === "añadir" ? 0 : slack(e));
      if (tree || tool !== "añadir") return onSelect(tree ? [tree] : []);
      const at = groundAt(e.clientX, e.clientY);
      if (at) onAdd(...at);
    };

    const onDown = (e: PointerEvent) => {
      if (e.target !== canvas) return;
      down.add(e.pointerId);
      const mine = gesture.kind === "zone" || gesture.kind === "drag";
      if (mine) return e.stopPropagation(); // un segundo dedo no mueve la cámara a mitad de gesto
      if (down.size > 1 || e.button !== 0) {
        gesture = { kind: "none" };
        return;
      }
      Object.assign(first, { id: e.pointerId, x: e.clientX, y: e.clientY, time: e.timeStamp, moved: false });
      const { tool, selected, field } = now.current;
      const [tree] = selected;
      gesture = { kind: "tap" };
      if (tool === "zona") gesture = { kind: "zone" };
      else if (tree && selected.length === 1) {
        const line = lineAt(e.clientX, e.clientY);
        const y = field.heightAt(tree.x, tree.z);
        const grow = line.from.distanceTo(new Vector3(tree.x, y, tree.z)) * slack(e);
        const wall = field.hit(line) ?? Infinity;
        const at = crownHit(line, tree, y, grow);
        if (at !== null && at < wall) {
          const s = onScreen(new Vector3(tree.x, y, tree.z));
          gesture = {
            kind: "drag",
            tree,
            base: new Vector2(s.x - e.clientX, s.y - e.clientY),
            name: `mover-${drags++}`,
          };
        }
      }
      if (gesture.kind !== "tap") {
        e.stopPropagation();
        canvas.setPointerCapture(e.pointerId);
      }
    };
    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerId !== first.id || gesture.kind === "none") return;
      if (Math.hypot(e.clientX - first.x, e.clientY - first.y) > SLOP[kindOf(e)]) first.moved = true;
      if (!first.moved) return;
      if (gesture.kind === "zone") showBand(e);
      if (gesture.kind !== "drag") return;
      // Se arrastra el pie del árbol, no el punto de la copa que se agarró.
      const at = groundAt(e.clientX + gesture.base.x, e.clientY + gesture.base.y);
      if (at) now.current.onMove(gesture.tree, ...at, gesture.name);
    };
    const onUp = (e: PointerEvent) => {
      down.delete(e.pointerId);
      if (e.pointerId === first.id) end(e);
    };
    const onCancel = (e: PointerEvent) => {
      down.delete(e.pointerId);
      if (e.pointerId === first.id) end(null);
    };

    root.addEventListener("pointerdown", onDown, true);
    addEventListener("pointermove", onPointerMove);
    addEventListener("pointerup", onUp);
    addEventListener("pointercancel", onCancel);
    return () => {
      root.removeEventListener("pointerdown", onDown, true);
      removeEventListener("pointermove", onPointerMove);
      removeEventListener("pointerup", onUp);
      removeEventListener("pointercancel", onCancel);
      showBand(null);
    };
  }, [gl, camera]);

  const [only] = props.selected;
  return props.selected.length === 1 && only ? <Footprint tree={only} field={props.field} /> : null;
}

/** Círculo en el suelo con el ancho de la copa, para compararlo con la foto. */
function Footprint({ tree, field }: { tree: SceneTree; field: HeightField }) {
  const invalidate = useThree((s) => s.invalidate);
  const line = useMemo(() => {
    const ring = Array.from({ length: 49 }, (_, i): SceneXZ => {
      const a = (i / 48) * Math.PI * 2;
      return [tree.x + Math.cos(a) * tree.radius_m, tree.z + Math.sin(a) * tree.radius_m];
    });
    const geometry = new LineGeometry();
    geometry.setPositions(drape(field, ring, 0.15));
    const l = new Line2(geometry, new LineMaterial({ color: HIGHLIGHT, linewidth: 4, depthTest: false }));
    l.renderOrder = 3;
    return l;
  }, [tree, field]);
  useEffect(() => {
    invalidate();
    return () => {
      line.geometry.dispose();
      line.material.dispose();
      invalidate();
    };
  }, [line, invalidate]);
  return <primitive object={line} />;
}
