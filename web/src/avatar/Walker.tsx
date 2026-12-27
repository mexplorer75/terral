import { useFrame, useThree } from "@react-three/fiber";
import { type RefObject, useEffect, useRef, useState } from "react";
import {
  CanvasTexture,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  type PerspectiveCamera,
  PlaneGeometry,
  Vector3,
} from "three";
import type { SceneXZ } from "../geo/frame";
import { type CameraApi, MOVES, TURNS, typing } from "../scene/CameraRig";
import { comic } from "../scene/comic";
import type { Pose } from "../scene/pose";
import { SUN } from "../scene/sun";
import { peek } from "../trees/peek";
import { strike } from "./gait";
import { type Place, startNear } from "./obstacles";
import { type Figure, person } from "./person";
import { clearance, move, type Orders, type Walk } from "./walk";

const HEAD = 1.5; // punto que mira la cámara de detrás
const EYES = 1.62;
const FOV = 55;
const TILT = 0.2; // de salida, la cámara un poco por encima
const DRAG = 0.0045; // radianes por píxel
const TURN = 1.8; // radianes por segundo con Q y E
const STEP = 0.05; // segundos
const CLOSE = 0.12; // plano cercano, para no cortar lo que se tiene delante

interface Props {
  place: Place;
  ring: SceneXZ[];
  camera: CameraApi;
  /** Desde los ojos, en vez de desde detrás. */
  first: boolean;
  /** Palanca del móvil. */
  stick: RefObject<Orders>;
  /** Con esto la palanca pide que se vuelva a dibujar. */
  wake: RefObject<(() => void) | null>;
  onReady: (ok: boolean) => void;
  onView: () => void;
  onLeave: () => void;
}

/** Mancha blanda bajo los pies. Las sombras de la escena no se rehacen a cada paso: costarían como todos los árboles. */
function shade() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const g = canvas.getContext("2d");
  if (g) {
    const blur = g.createRadialGradient(32, 32, 2, 32, 32, 32);
    blur.addColorStop(0, "rgb(24 22 30 / 0.8)");
    blur.addColorStop(0.45, "rgb(24 22 30 / 0.5)");
    blur.addColorStop(1, "rgb(24 22 30 / 0)");
    g.fillStyle = blur;
    g.fillRect(0, 0, 64, 64);
  }
  const map = new CanvasTexture(canvas);
  const material = new MeshBasicMaterial({
    map,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });
  // En el dibujo, de borde nítido.
  material.onBeforeCompile = (shader) => {
    shader.uniforms.comic = comic;
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float comic;")
      .replace(
        "#include <opaque_fragment>",
        "if (comic > 0.5) diffuseColor.a = 0.5 * smoothstep(0.26, 0.3, diffuseColor.a);\n#include <opaque_fragment>",
      );
  };
  // Alargada hacia el lado contrario al sol, con los pies cerca de un extremo.
  const long = 1.9;
  const plane = new PlaneGeometry(0.85, long).rotateX(-Math.PI / 2).translate(0, 0, long / 2 - 0.42);
  const mesh = new Mesh(plane, material);
  mesh.rotation.order = "YXZ";
  mesh.rotation.y = Math.atan2(-SUN.x, -SUN.z);
  return {
    mesh,
    dispose() {
      plane.dispose();
      material.dispose();
      map.dispose();
    },
  };
}

interface Look {
  /** Giro de la cámara alrededor del que camina, como en `Pose`. */
  azimuth: number;
  pitch: number;
  far: number;
  /** Distancia de ahora, que va hacia la que cabe. */
  now: number;
}

/** El que camina por la finca, con la cámara siguiéndolo. */
export function Walker({ place, ring, camera, first, stick, wake, onReady, onView, onLeave }: Props) {
  const lens = useThree((s) => s.camera) as PerspectiveCamera;
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);
  const [figure, setFigure] = useState<Figure | null>(null);
  const [blob, setBlob] = useState<ReturnType<typeof shade> | null>(null);
  const walk = useRef<Walk>({ x: 0, y: 0, z: 0, heading: 0, speed: 0, pace: 0, phase: 0 });
  const look = useRef<Look>({ azimuth: 0, pitch: TILT, far: 4, now: 4 });
  const driving = useRef(false);
  const moving = useRef(false);
  const keys = useRef(new Set<string>());
  const now = useRef({ place, onReady, onView, onLeave });
  now.current = { place, onReady, onView, onLeave };

  useEffect(() => {
    let gone = false;
    let made: Figure | null = null;
    let under: ReturnType<typeof shade> | null = null;
    // Generar el cuerpo ocupa al navegador un momento: antes se deja pintar el aviso.
    const timer = setTimeout(async () => {
      made = person();
      under = shade();
      const l = look.current;
      const w = walk.current;
      let found = true;
      const arrived = camera.lend((free): Pose => {
        const at = startNear(now.current.place, ring, [free.target[0], free.target[2]]);
        if (!at) {
          found = false;
          return free;
        }
        [w.x, w.z] = at;
        w.y = now.current.place.floor(...at);
        l.azimuth = free.azimuth;
        w.heading = l.azimuth + Math.PI;
        const flat = Math.cos(l.pitch);
        const way = [Math.sin(l.azimuth) * flat, Math.sin(l.pitch), Math.cos(l.azimuth) * flat] as const;
        l.now = clearance(now.current.place, [w.x, w.y + HEAD, w.z], way, l.far);
        return {
          target: [w.x, w.y + HEAD, w.z],
          distance: l.now,
          polar: Math.PI / 2 - l.pitch,
          azimuth: l.azimuth,
          fov: FOV,
        };
      });
      if (found) {
        setFigure(made);
        setBlob(under);
      }
      if (!(await arrived) || gone) return;
      driving.current = found;
      now.current.onReady(found);
      invalidate();
    }, 60);
    return () => {
      gone = true;
      clearTimeout(timer);
      driving.current = false;
      peek.value = 0;
      made?.dispose();
      under?.dispose();
      invalidate();
    };
  }, [camera, ring, invalidate]);

  useEffect(() => {
    const held = keys.current;
    const down = (e: KeyboardEvent) => {
      if (typing(e)) return;
      if (e.code === "Escape") return now.current.onLeave();
      if (e.code === "KeyV" && !e.repeat) return now.current.onView();
      if (!(e.code in MOVES || e.code in TURNS || e.key === "Shift")) return;
      if (e.key !== "Shift") e.preventDefault();
      held.add(e.code);
      invalidate();
    };
    const up = (e: KeyboardEvent) => held.delete(e.code);
    const release = () => held.clear();
    addEventListener("keydown", down);
    addEventListener("keyup", up);
    addEventListener("blur", release);

    const canvas = gl.domElement;
    let finger: number | null = null;
    let [x, y] = [0, 0];
    const grab = (e: PointerEvent) => {
      if (finger !== null) return;
      finger = e.pointerId;
      [x, y] = [e.clientX, e.clientY];
    };
    const drag = (e: PointerEvent) => {
      if (e.pointerId !== finger || !driving.current) return;
      const l = look.current;
      l.azimuth -= (e.clientX - x) * DRAG;
      l.pitch += (e.clientY - y) * DRAG;
      [x, y] = [e.clientX, e.clientY];
      invalidate();
    };
    const drop = (e: PointerEvent) => {
      if (e.pointerId === finger) finger = null;
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const l = look.current;
      l.far = MathUtils.clamp(l.far * Math.exp(e.deltaY * 0.0012), 2, 9);
      invalidate();
    };
    canvas.addEventListener("pointerdown", grab);
    canvas.addEventListener("wheel", wheel, { passive: false });
    addEventListener("pointermove", drag);
    addEventListener("pointerup", drop);
    addEventListener("pointercancel", drop);
    return () => {
      removeEventListener("keydown", down);
      removeEventListener("keyup", up);
      removeEventListener("blur", release);
      canvas.removeEventListener("pointerdown", grab);
      canvas.removeEventListener("wheel", wheel);
      removeEventListener("pointermove", drag);
      removeEventListener("pointerup", drop);
      removeEventListener("pointercancel", drop);
      release();
    };
  }, [gl, invalidate]);

  // Con sus ojos se empieza mirando al frente.
  useEffect(() => {
    look.current.pitch = first ? 0.06 : TILT;
  }, [first]);
  // Al cambiar de vista o de estorbos hay que volver a dibujar.
  useEffect(() => invalidate(), [first, place, invalidate]);

  useEffect(() => {
    wake.current = () => invalidate();
    return () => {
      wake.current = null;
    };
  }, [wake, invalidate]);

  const eye = useRef(new Vector3());
  useFrame((_, elapsed) => {
    if (!figure || !blob) return;
    const [w, l] = [walk.current, look.current];
    // Tras un rato quieto, el primer fotograma traería un salto.
    const dt = Math.min(elapsed, moving.current ? 0.3 : STEP);
    let busy = false;
    if (driving.current) {
      const o: Orders = { ...stick.current };
      let turn = 0;
      for (const code of keys.current) {
        const m = MOVES[code];
        if (m) {
          o.ahead += m[0];
          o.right += m[1];
        }
        if (code.startsWith("Shift")) o.run = true;
        turn += TURNS[code] ?? 0;
      }
      l.azimuth += turn * TURN * dt;
      busy = turn !== 0;
      // Con pocos fotogramas se avanza a pasos cortos, para no saltarse ningún estorbo.
      for (let left = dt; left > 1e-4; left -= STEP)
        busy = move(w, o, l.azimuth + Math.PI, Math.min(left, STEP), place) || busy;
      // Al ir de lado la cámara se va poniendo detrás, salvo de frente a ella.
      if (!first && w.pace > 0.2 && !turn && o.ahead >= 0)
        l.azimuth += Math.sin(w.heading - l.azimuth - Math.PI) * 0.7 * dt;
    }

    const { object } = figure;
    object.position.set(w.x, w.y, w.z);
    object.rotation.y = w.heading;
    object.visible = !(first && driving.current);
    const [sin, cos] = [Math.sin(w.heading), Math.cos(w.heading)];
    const level = (x: number, z: number) => {
      const y = place.floor(x, z);
      return Number.isNaN(y) ? 0 : y - w.y;
    };
    strike(figure, w.phase, w.pace, (ahead, side) =>
      level(w.x + side * cos + ahead * sin, w.z - side * sin + ahead * cos),
    );
    const { mesh } = blob;
    mesh.position.set(w.x, w.y + 0.03, w.z);
    const [sx, cx] = [Math.sin(mesh.rotation.y), Math.cos(mesh.rotation.y)];
    mesh.rotation.x = -Math.atan(level(w.x + sx, w.z + cx) - level(w.x, w.z));
    mesh.rotation.z = Math.atan(
      (level(w.x + cx * 0.5, w.z - sx * 0.5) - level(w.x - cx * 0.5, w.z + sx * 0.5)) / 1,
    );

    if (!driving.current) return;
    l.pitch = first ? MathUtils.clamp(l.pitch, -1.2, 1.3) : MathUtils.clamp(l.pitch, -0.35, 1.3);
    const flat = Math.cos(l.pitch);
    const way = [Math.sin(l.azimuth) * flat, Math.sin(l.pitch), Math.cos(l.azimuth) * flat] as const;
    const at = eye.current;
    if (first) {
      at.set(w.x, w.y + EYES, w.z);
      lens.position.copy(at);
      at.set(at.x - way[0], at.y - way[1], at.z - way[2]);
    } else {
      at.set(w.x, w.y + HEAD, w.z);
      const fits = clearance(place, [at.x, at.y, at.z], way, l.far);
      // Se acerca deprisa, para no atravesar nada, y se aleja despacio.
      l.now = MathUtils.damp(l.now, fits, fits < l.now ? 14 : 3, dt);
      if (Math.abs(l.now - fits) > 0.01) busy = true;
      lens.position.set(at.x + way[0] * l.now, at.y + way[1] * l.now, at.z + way[2] * l.now);
    }
    lens.lookAt(at);
    if (lens.near !== CLOSE || lens.fov !== FOV) {
      lens.near = CLOSE;
      lens.fov = FOV;
      lens.updateProjectionMatrix();
    }
    peek.value = first ? -1 : l.now;
    camera.aim(at, l.azimuth);
    gl.domElement.dataset.walker = `${w.x.toFixed(2)},${w.z.toFixed(2)}`; // para las pruebas de navegador
    moving.current = busy;
    if (busy) invalidate();
  });

  if (!figure || !blob) return null;
  return (
    <>
      <primitive object={figure.object} />
      <primitive object={blob.mesh} />
    </>
  );
}
