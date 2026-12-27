import { useFrame, useThree } from "@react-three/fiber";
import { type RefObject, useEffect, useLayoutEffect, useRef } from "react";
import { MathUtils, type PerspectiveCamera, Vector3 } from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { SceneXZ } from "../geo/frame";
import type { HeightField } from "./heightField";

const CLEARANCE = 2; // metros que la cámara mantiene sobre el suelo
const TURN = 1.4; // radianes por segundo con Q y E
const MOVES: Record<string, [ahead: number, right: number]> = {
  KeyW: [1, 0],
  ArrowUp: [1, 0],
  KeyS: [-1, 0],
  ArrowDown: [-1, 0],
  KeyD: [0, 1],
  ArrowRight: [0, 1],
  KeyA: [0, -1],
  ArrowLeft: [0, -1],
};
const TURNS: Record<string, number> = { KeyQ: 1, KeyE: -1 };

const typing = (e: KeyboardEvent) =>
  e.target instanceof HTMLInputElement || e.ctrlKey || e.metaKey || e.altKey;

export interface CameraApi {
  north: () => void;
}

interface Props {
  field: HeightField;
  ring: SceneXZ[];
  /** Aguja de la brújula: se gira aquí, sin pasar por React en cada fotograma. */
  needle: RefObject<SVGSVGElement | null>;
  api: RefObject<CameraApi | null>;
}

/** Cámara libre alrededor de un punto del suelo. Nunca baja del terreno. */
export function CameraRig({ field, ring, needle, api }: Props) {
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const dom = useThree((s) => s.gl.domElement);
  const invalidate = useThree((s) => s.invalidate);
  const controls = useRef<OrbitControls>(null);
  const pressed = useRef(new Set<string>());

  useLayoutEffect(() => {
    const c = new OrbitControls(camera, dom);
    c.enableDamping = !matchMedia("(prefers-reduced-motion: reduce)").matches;
    c.dampingFactor = 0.12;
    c.screenSpacePanning = false; // desplazarse es moverse por el suelo, no por la pantalla
    c.zoomToCursor = true;
    c.maxPolarAngle = MathUtils.degToRad(88);
    c.minDistance = 6;

    const xs = ring.map((p) => p[0]);
    const zs = ring.map((p) => p[1]);
    const x = (Math.min(...xs) + Math.max(...xs)) / 2;
    const z = (Math.min(...zs) + Math.max(...zs)) / 2;
    const radius = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs)) / 2;
    const y = groundAt(field, x, z);
    // La parcela entera, vista desde el sur como en el mapa. En vertical manda el ancho de la pantalla.
    const half = Math.tan(MathUtils.degToRad(camera.fov / 2)) * Math.min(1, camera.aspect);
    const distance = (radius / half) * 0.92;
    const tilt = MathUtils.degToRad(38);
    c.target.set(x, y, z);
    camera.position.set(x, y + distance * Math.sin(tilt), z + distance * Math.cos(tilt));
    c.maxDistance = Math.max(distance * 2.5, 400);
    c.update();
    const changed = () => invalidate();
    c.addEventListener("change", changed);
    controls.current = c;
    api.current = {
      north: () => {
        const flat = Math.hypot(camera.position.x - c.target.x, camera.position.z - c.target.z);
        camera.position.set(c.target.x, camera.position.y, c.target.z + flat);
        invalidate();
      },
    };
    invalidate();
    return () => {
      c.removeEventListener("change", changed);
      c.dispose();
      controls.current = null;
      api.current = null;
    };
  }, [camera, dom, field, ring, invalidate, api]);

  useEffect(() => {
    const keys = pressed.current;
    const down = (e: KeyboardEvent) => {
      if (typing(e) || !(e.code in MOVES || e.code in TURNS)) return;
      e.preventDefault();
      keys.add(e.code);
      invalidate();
    };
    const up = (e: KeyboardEvent) => keys.delete(e.code);
    const release = () => keys.clear();
    addEventListener("keydown", down);
    addEventListener("keyup", up);
    addEventListener("blur", release);
    return () => {
      removeEventListener("keydown", down);
      removeEventListener("keyup", up);
      removeEventListener("blur", release);
      release();
    };
  }, [invalidate]);

  const eye = useRef(new Vector3());
  useFrame((_, elapsed) => {
    const c = controls.current;
    if (!c) return;
    // Tras un rato quieta no hay fotogramas y el primero traería un salto.
    const dt = Math.min(elapsed, 0.05);
    const offset = eye.current.copy(camera.position).sub(c.target);

    let ahead = 0;
    let right = 0;
    let turn = 0;
    for (const code of pressed.current) {
      const m = MOVES[code];
      if (m) {
        ahead += m[0];
        right += m[1];
      }
      turn += TURNS[code] ?? 0;
    }
    if (ahead || right) {
      const step = (Math.max(offset.length(), 20) * 0.8 * dt) / Math.hypot(ahead, right);
      const heading = Math.atan2(-offset.x, -offset.z);
      const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
      c.target.x += (sin * ahead - cos * right) * step;
      c.target.z += (cos * ahead + sin * right) * step;
    }
    if (turn) offset.applyAxisAngle(camera.up, turn * TURN * dt);

    // El punto que se mira no sale del terreno y sigue su altura.
    const [x, z] = field.clamp(c.target.x, c.target.z);
    c.target.set(x, MathUtils.damp(c.target.y, groundAt(field, x, z), 8, dt), z);
    camera.position.copy(c.target).add(offset);
    c.update();

    const floor = groundAt(field, camera.position.x, camera.position.z) + CLEARANCE;
    if (camera.position.y < floor) {
      camera.position.y = floor;
      camera.lookAt(c.target);
    }
    if (needle.current) needle.current.style.transform = `rotate(${c.getAzimuthalAngle()}rad)`;
    if (pressed.current.size || Math.abs(c.target.y - groundAt(field, x, z)) > 0.05) invalidate();
  });

  return null;
}

/** Suelo para la cámara: fuera del terreno vale el borde más próximo, y donde falta el dato, lo más alto. */
function groundAt(field: HeightField, x: number, z: number) {
  const y = field.heightAt(...field.clamp(x, z));
  return Number.isNaN(y) ? field.highest : y;
}
