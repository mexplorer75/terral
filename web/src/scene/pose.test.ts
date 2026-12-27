import { PerspectiveCamera, Vector3 } from "three";
import { expect, test } from "vitest";
import { metresPerPixel, mix, offsetOf, type Pose, poseFrom, poseOfMap } from "./pose";

const map = { center: [30, -20] as [number, number], lat: 36.757, zoom: 17, bearing: 0, pitch: 0 };
const [WIDTH, HEIGHT] = [1280, 800];

/** Píxel de la pantalla donde cae un punto del suelo. */
function pixel(pose: Pose, point: [number, number, number]) {
  const camera = new PerspectiveCamera(pose.fov, WIDTH / HEIGHT, 1, 60000);
  camera.position.set(...pose.target).add(new Vector3(...offsetOf(pose)));
  camera.lookAt(...pose.target);
  camera.updateMatrixWorld();
  const p = new Vector3(...point).project(camera);
  return [((p.x + 1) / 2) * WIDTH, ((1 - p.y) / 2) * HEIGHT];
}

test("cada punto cae en el mismo píxel que en el mapa", () => {
  const pose = poseOfMap(map, 180, HEIGHT);
  const m = metresPerPixel(map.lat, map.zoom);
  const [x, y] = pixel(pose, [30 + 200 * m, 180, -20 - 100 * m]); // 200 px al este y 100 al norte
  expect(x).toBeCloseTo(WIDTH / 2 + 200, 0);
  expect(y).toBeCloseTo(HEIGHT / 2 - 100, 0);
});

test("un monte de 30 m apenas se mueve respecto al mapa", () => {
  const pose = poseOfMap(map, 180, HEIGHT);
  const m = metresPerPixel(map.lat, map.zoom);
  const [x] = pixel(pose, [30 + 300 * m, 210, -20]);
  expect(Math.abs((x ?? 0) - (WIDTH / 2 + 300))).toBeLessThan(4);
});

test("al abrir el objetivo, el terreno que se ve cambia de forma pareja", () => {
  const seen = (p: Pose) => p.distance * Math.tan((p.fov * Math.PI) / 360);
  const a = poseOfMap(map, 180, HEIGHT);
  const b: Pose = { ...a, distance: 300, fov: 45 };
  expect(seen(mix(a, b, 0.5))).toBeCloseTo(Math.sqrt(seen(a) * seen(b)), 6);
  expect(mix(a, b, 1).distance).toBeCloseTo(300, 6);
});

test("respeta el giro del mapa: con rumbo 90, el este queda arriba", () => {
  const pose = poseOfMap({ ...map, bearing: 90 }, 180, HEIGHT);
  const m = metresPerPixel(map.lat, map.zoom);
  const [x, y] = pixel(pose, [30 + 100 * m, 180, -20]);
  expect(x).toBeCloseTo(WIDTH / 2, 0);
  expect(y).toBeCloseTo(HEIGHT / 2 - 100, 0);
});

test("una vista se recupera de la posición de la cámara", () => {
  const pose: Pose = { target: [1, 2, 3], distance: 250, polar: 0.9, azimuth: -2.5, fov: 45 };
  const back = poseFrom(pose.target, offsetOf(pose), 45);
  expect([back.distance, back.polar, back.azimuth]).toEqual([
    expect.closeTo(250, 6),
    expect.closeTo(0.9, 6),
    expect.closeTo(-2.5, 6),
  ]);
});

test("el vuelo empieza y acaba donde debe y gira por el lado corto", () => {
  const a: Pose = { target: [0, 0, 0], distance: 100, polar: 0.1, azimuth: 3, fov: 45 };
  const b: Pose = { target: [10, 20, 30], distance: 400, polar: 1, azimuth: -3, fov: 45 };
  expect(mix(a, b, 0)).toEqual(a);
  const end = mix(a, b, 1);
  expect(offsetOf(end)).toEqual(offsetOf(b).map((v) => expect.closeTo(v, 6)));
  expect(Math.abs(mix(a, b, 0.5).azimuth)).toBeCloseTo(Math.PI, 6);
  expect(mix(a, b, 0.5).distance).toBeCloseTo(200, 6);
});
