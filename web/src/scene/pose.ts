import type { SceneXZ } from "../geo/frame";

/** Una vista de la cámara: qué punto mira, desde qué distancia y desde qué lado. */
export interface Pose {
  target: [x: number, y: number, z: number];
  distance: number;
  /** Radianes desde la vertical: 0 es mirar recto hacia abajo. */
  polar: number;
  /** Radianes alrededor de la vertical: 0 es estar al sur, con el norte arriba. */
  azimuth: number;
  /** Apertura vertical, en grados. */
  fov: number;
}

const EARTH = 40_075_016.686; // circunferencia de la proyección del mapa web, en metros
const TILE = 512; // píxeles del mundo entero con zoom 0 en MapLibre
const NEARLY_ZERO = 1e-3; // justo en la vertical no se sabría hacia dónde queda el norte
// Un teleobjetivo desde muy lejos ve el relieve casi plano, como el mapa: así las dos lindes coinciden.
const MAP_FOV = 8;
const FARTHEST = 40_000;

const half = (fov: number) => Math.tan((fov * Math.PI) / 360);

/** Metros de terreno por píxel en el centro del mapa. */
export const metresPerPixel = (lat: number, zoom: number) =>
  (EARTH * Math.cos((lat * Math.PI) / 180)) / (TILE * 2 ** zoom);

interface MapState {
  center: SceneXZ;
  lat: number;
  zoom: number;
  /** Grados, como en MapLibre: rumbo hacia arriba en la pantalla e inclinación. */
  bearing: number;
  pitch: number;
}

/** La vista 3D que enseña lo mismo que el mapa, al mismo tamaño. */
export function poseOfMap(map: MapState, ground: number, screenHeight: number): Pose {
  return {
    target: [map.center[0], ground, map.center[1]],
    distance: Math.min((metresPerPixel(map.lat, map.zoom) * screenHeight) / 2 / half(MAP_FOV), FARTHEST),
    polar: Math.max((map.pitch * Math.PI) / 180, NEARLY_ZERO),
    azimuth: (-map.bearing * Math.PI) / 180,
    fov: MAP_FOV,
  };
}

/** Posición de la cámara respecto al punto que mira. */
export function offsetOf({ distance, polar, azimuth }: Pose): [number, number, number] {
  const flat = distance * Math.sin(polar);
  return [flat * Math.sin(azimuth), distance * Math.cos(polar), flat * Math.cos(azimuth)];
}

export function poseFrom(target: Pose["target"], [x, y, z]: Pose["target"], fov: number): Pose {
  const distance = Math.hypot(x, y, z);
  return { target, distance, polar: Math.acos(Math.min(1, y / distance)), azimuth: Math.atan2(x, z), fov };
}

/**
 * Vista intermedia. Gira por el lado corto. Lo que cambia de forma pareja es cuánto terreno se ve, y de ahí sale
 * la distancia: así abrir el objetivo no parece un acelerón.
 */
export function mix(a: Pose, b: Pose, t: number): Pose {
  const at = (p: number, q: number) => p + (q - p) * t;
  const turn = Math.atan2(Math.sin(b.azimuth - a.azimuth), Math.cos(b.azimuth - a.azimuth));
  const fov = at(a.fov, b.fov);
  const seen = a.distance * half(a.fov);
  return {
    fov,
    target: [at(a.target[0], b.target[0]), at(a.target[1], b.target[1]), at(a.target[2], b.target[2])],
    distance: (seen * ((b.distance * half(b.fov)) / seen) ** t) / half(fov),
    polar: at(a.polar, b.polar),
    azimuth: a.azimuth + turn * t,
  };
}

export const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
