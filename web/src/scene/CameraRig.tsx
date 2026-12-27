import { useFrame, useThree } from "@react-three/fiber";
import { type RefObject, useEffect, useLayoutEffect, useRef } from "react";
import { MathUtils, type PerspectiveCamera, Vector3 } from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { SceneXZ } from "../geo/frame";
import type { HeightField } from "./heightField";
import { ease, mix, offsetOf, type Pose, poseFrom } from "./pose";

const CLEARANCE = 2; // metros que la cámara mantiene sobre el suelo
const TURN = 1.4; // radianes por segundo con Q y E
export const MOVES: Record<string, [ahead: number, right: number]> = {
  KeyW: [1, 0],
  ArrowUp: [1, 0],
  KeyS: [-1, 0],
  ArrowDown: [-1, 0],
  KeyD: [0, 1],
  ArrowRight: [0, 1],
  KeyA: [0, -1],
  ArrowLeft: [0, -1],
};
export const TURNS: Record<string, number> = { KeyQ: 1, KeyE: -1 };

export const typing = (e: KeyboardEvent) =>
  e.target instanceof HTMLInputElement ||
  e.target instanceof HTMLSelectElement ||
  e.ctrlKey ||
  e.metaKey ||
  e.altKey;

export const NEAR = 0.5;
const FLIGHT_MS = 1300;

interface Flight {
  from: Pose;
  to: Pose;
  start: number | null;
  done: (arrived: boolean) => void;
}

export interface CameraApi {
  north: () => void;
  /** Vuela desde la vista del mapa hasta donde se dejó la cámara. */
  enter: (view: Pose) => void;
  /** Vuela hasta la vista del mapa. Da `false` si algo la interrumpe antes de llegar. */
  leave: (view: Pose) => Promise<boolean>;
  ground: (x: number, z: number) => number;
  /** Cede la cámara: vuela hasta `to(…)` y ya no la toca. Da `false` si algo la interrumpe. */
  lend: (to: (looking: Pose) => Pose) => Promise<boolean>;
  /** Mientras está cedida, qué punto mira y con qué giro. */
  aim: (target: Vector3, azimuth: number) => void;
  /** Recupera la cámara y vuelve a donde estaba antes de cederla. */
  recover: () => void;
}

interface Props {
  field: HeightField;
  ring: SceneXZ[];
  /** Aguja de la brújula: se gira aquí, sin pasar por React en cada fotograma. */
  needle: RefObject<SVGSVGElement | null>;
  onReady: (api: CameraApi | null) => void;
}

/** Cámara libre alrededor de un punto del suelo. Nunca baja del terreno. */
export function CameraRig({ field, ring, needle, onReady }: Props) {
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const dom = useThree((s) => s.gl.domElement);
  const invalidate = useThree((s) => s.invalidate);
  const controls = useRef<OrbitControls>(null);
  const pressed = useRef(new Set<string>());
  const flight = useRef<Flight>(null);
  // Hacer un bancal cambia el relieve, y no por eso se suelta la cámara.
  const land = useRef(field);
  land.current = field;
  useEffect(() => invalidate(), [field, invalidate]);

  useLayoutEffect(() => {
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const c = new OrbitControls(camera, dom);
    c.enabled = false; // hasta que la cámara aterriza
    c.enableDamping = !still;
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
    const y = groundAt(land.current, x, z);
    // La parcela entera, vista desde el sur como en el mapa. En vertical manda el ancho de la pantalla.
    const half = Math.tan(MathUtils.degToRad(camera.fov / 2)) * Math.min(1, camera.aspect);
    const distance = (radius / half) * 0.92;
    const tilt = MathUtils.degToRad(38);
    c.maxDistance = Math.max(distance * 2.5, 400);
    // Donde se dejó la cámara; la primera vez, la vista general.
    let home: Pose = { target: [x, y, z], distance, polar: Math.PI / 2 - tilt, azimuth: 0, fov: camera.fov };
    let hidden = true;
    const changed = () => invalidate();
    c.addEventListener("change", changed);
    controls.current = c;

    const current = () => {
      const offset = camera.position.clone().sub(c.target);
      return poseFrom(c.target.toArray(), offset.toArray(), camera.fov);
    };
    const place = (p: Pose) => {
      setView(camera, c.target, p);
      camera.lookAt(c.target);
    };
    const fly = (from: Pose, to: Pose) =>
      new Promise<boolean>((done) => {
        flight.current?.done(false);
        flight.current = null;
        c.enabled = false;
        if (still) {
          place(to);
          done(true);
        } else flight.current = { from, to, start: null, done };
        invalidate();
      });

    const goHome = async () => {
      if (!(await fly(current(), home))) return;
      camera.near = NEAR;
      camera.updateProjectionMatrix();
      c.enabled = true;
      invalidate();
    };
    /** Recuerda la vista libre para volver a ella. */
    const keep = () => {
      if (!c.enabled) return;
      // Sin frenarla, la inercia del último gesto seguiría pendiente y movería la cámara al volver.
      c.enableDamping = false;
      c.update();
      c.enableDamping = !still;
      home = current();
    };

    onReady({
      ground: (px, pz) => groundAt(land.current, px, pz),
      enter: async (view) => {
        if (hidden) place(view);
        hidden = false;
        await goHome();
      },
      lend: (to) => {
        keep();
        return fly(current(), to(home));
      },
      aim: (target, azimuth) => {
        c.target.copy(target);
        if (needle.current) needle.current.style.transform = `rotate(${azimuth}rad)`;
      },
      recover: goHome,
      leave: async (view) => {
        keep();
        hidden = await fly(current(), view);
        return hidden;
      },
      north: () => {
        const flat = Math.hypot(camera.position.x - c.target.x, camera.position.z - c.target.z);
        camera.position.set(c.target.x, camera.position.y, c.target.z + flat);
        invalidate();
      },
    });
    return () => {
      flight.current?.done(false);
      flight.current = null;
      c.removeEventListener("change", changed);
      c.dispose();
      controls.current = null;
      onReady(null);
    };
  }, [camera, dom, ring, invalidate, onReady]);

  useEffect(() => {
    const keys = pressed.current;
    const down = (e: KeyboardEvent) => {
      if (!controls.current?.enabled || typing(e) || !(e.code in MOVES || e.code in TURNS)) return;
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
    const f = flight.current;
    if (f) {
      f.start ??= performance.now(); // el primer fotograma puede tardar: el tiempo cuenta desde que se ve
      const t = Math.min(1, (performance.now() - f.start) / FLIGHT_MS);
      const p = mix(f.from, f.to, ease(t));
      setView(camera, c.target, p);
      keepAbove(field, camera);
      camera.lookAt(c.target);
      if (needle.current) needle.current.style.transform = `rotate(${p.azimuth}rad)`;
      if (t === 1) {
        flight.current = null;
        f.done(true);
      }
      invalidate();
      return;
    }
    if (!c.enabled) return;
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

    if (keepAbove(field, camera)) camera.lookAt(c.target);
    if (needle.current) needle.current.style.transform = `rotate(${c.getAzimuthalAngle()}rad)`;
    if (pressed.current.size || Math.abs(c.target.y - groundAt(field, x, z)) > 0.05) invalidate();
  });

  return null;
}

function setView(camera: PerspectiveCamera, target: Vector3, p: Pose) {
  const [x, y, z] = offsetOf(p);
  target.set(...p.target);
  camera.position.set(target.x + x, target.y + y, target.z + z);
  camera.fov = p.fov;
  // Desde lejos, un plano cercano a medio metro dejaría sin precisión la profundidad.
  camera.near = Math.max(NEAR, p.distance / 200);
  camera.updateProjectionMatrix();
}

function keepAbove(field: HeightField, camera: PerspectiveCamera) {
  const floor = groundAt(field, camera.position.x, camera.position.z) + CLEARANCE;
  if (camera.position.y >= floor) return false;
  camera.position.y = floor;
  return true;
}

/** Suelo para la cámara: fuera del terreno vale el borde más próximo, y donde falta el dato, lo más alto. */
function groundAt(field: HeightField, x: number, z: number) {
  const y = field.heightAt(...field.clamp(x, z));
  return Number.isNaN(y) ? field.highest : y;
}
