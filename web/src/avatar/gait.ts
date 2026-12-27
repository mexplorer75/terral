import { MathUtils, Quaternion, Vector3 } from "three";
import { type Figure, PLACE } from "./person";

export const WALK = 1.5; // m/s
export const RUN = 4.5;

const { lerp, smoothstep } = MathUtils;
const THIGH = PLACE.caderaI[1] - PLACE.rodillaI[1];
const SHIN = PLACE.rodillaI[1] - PLACE.tobilloI[1];
const ANKLE = PLACE.tobilloI[1]; // altura del tobillo con el pie plano
const HIP = PLACE.caderaI[1];
const BALL = 0.135; // del tobillo a la bola del pie
const HEEL = 0.05;

const OPEN = 0.698; // lo abiertos que salen los brazos, en radianes
const axis = new Vector3();
const twist = new Quaternion();

/** Cómo es el paso a una velocidad: de quieto a andar y de andar a correr. */
function style(speed: number) {
  const run = smoothstep(speed, WALK * 1.15, RUN * 0.8);
  const move = Math.min(1, speed / WALK);
  return {
    run,
    move,
    period: lerp(lerp(1.15, 0.92, move), 0.66, run), // segundos de una zancada, los dos pasos
    stance: lerp(0.61, 0.28, run), // parte de la zancada con el pie en el suelo
    lift: lerp(0.07, 0.2, run) * move,
  };
}

/** Avance de la zancada, de 0 a 1, en `dt` segundos. */
export const advance = (phase: number, speed: number, dt: number) => (phase + dt / style(speed).period) % 1;

/**
 * Dónde está el tobillo, en metros por delante de la cadera y por encima del suelo, y cuánto se inclina el pie (positivo,
 * la punta hacia abajo). Mientras pisa retrocede justo a la velocidad de la marcha: el pie no patina.
 */
export function step(phase: number, speed: number) {
  const s = style(speed);
  const travel = speed * s.period * s.stance;
  const front = travel * 0.42;
  const strike = -0.3 * s.move * (1 - s.run); // se apoya primero el talón
  const push = lerp(0.85, 1.05, s.run) * s.move; // y se despega por la punta
  let ahead: number;
  let up = 0;
  let pitch: number;
  if (phase < s.stance) {
    const t = phase / s.stance;
    ahead = front - travel * t;
    pitch = strike * (1 - smoothstep(t, 0, 0.18)) + push * smoothstep(t, 0.55, 1) ** 1.5;
  } else {
    const t = (phase - s.stance) / (1 - s.stance);
    ahead = front - travel * (1 - t * t * (3 - 2 * t));
    up = s.lift * Math.sin(Math.PI * t) * (1 + 0.5 * (1 - t));
    pitch = lerp(push, strike, smoothstep(t, 0, 0.75));
  }
  // El pie gira sobre la punta o sobre el talón, no sobre el tobillo.
  const pivot = pitch > 0 ? BALL : -HEEL;
  return {
    ahead: ahead + pivot * (1 - Math.cos(pitch)) + ANKLE * Math.sin(pitch),
    up: up + ANKLE * Math.cos(pitch) + pivot * Math.sin(pitch),
    pitch,
  };
}

/** Ángulos de cadera y rodilla para que el tobillo llegue a un sitio, medido desde la cadera. */
export function reach(ahead: number, down: number) {
  const far = Math.min(Math.hypot(ahead, down), (THIGH + SHIN) * 0.999);
  const bend = Math.PI - Math.acos((THIGH ** 2 + SHIN ** 2 - far ** 2) / (2 * THIGH * SHIN));
  const fore = Math.acos(MathUtils.clamp((THIGH ** 2 + far ** 2 - SHIN ** 2) / (2 * THIGH * far), -1, 1));
  return { hip: Math.atan2(-ahead, down) - fore, knee: bend };
}

/** Pone la figura en un momento de la marcha. `ground` da el desnivel del suelo a esos metros por delante y al lado. */
export function strike(
  f: Figure,
  phase: number,
  speed: number,
  ground: (ahead: number, side: number) => number,
) {
  const s = style(speed);
  const { bones: b } = f;
  const wave = Math.cos(2 * Math.PI * phase); // el pie izquierdo pisa en 0
  const legs = [
    { side: 1, at: step(phase, speed), hip: b.caderaI, knee: b.rodillaI, ankle: b.tobilloI },
    { side: -1, at: step((phase + 0.5) % 1, speed), hip: b.caderaD, knee: b.rodillaD, ankle: b.tobilloD },
  ].map((leg) => ({ ...leg, floor: ground(leg.at.ahead, leg.side * PLACE.caderaI[0]) }));

  // Al correr, la cadera baja en cada apoyo y sube en el vuelo.
  const bob = -0.02 * s.run * (1 + Math.cos(4 * Math.PI * (phase - s.stance / 2)));
  // Nunca más alta de lo que da la pierna estirada: por eso sube al pasar sobre el pie y baja al abrir el paso.
  const leg = (THIGH + SHIN) * 0.997;
  const [p, q] = legs.map(
    (l) => l.floor + l.at.up + Math.sqrt(leg ** 2 - Math.min(Math.abs(l.at.ahead), leg * 0.8) ** 2),
  );
  const soft = 0.03 * s.move;
  const least =
    Math.min(p as number, q as number) -
    Math.max(0, soft - Math.abs((p as number) - (q as number))) ** 2 / (4 * soft || 1);
  const height = Math.min(least, HIP + 0.02) - 0.012 * s.move + bob;
  const lean = lerp(0.02, 0.2, s.run) * s.move;

  b.pelvis.position.y = PLACE.pelvis[1] - HIP + height;
  b.pelvis.rotation.set(lean * 0.4, -0.09 * s.move * wave, 0.035 * s.move * Math.sin(2 * Math.PI * phase));
  b.tronco.rotation.set(lean * 0.4, 0.09 * s.move * wave, 0);
  b.pecho.rotation.set(lean * 0.4, 0.1 * s.move * wave, -0.03 * s.move * Math.sin(2 * Math.PI * phase));
  b.cuello.rotation.set(-lean * 0.5, -0.06 * s.move * wave, 0);
  b.cabeza.rotation.set(-lean * 0.45, -0.04 * s.move * wave, 0);

  for (const { at, hip, knee, ankle, floor } of legs) {
    const angles = reach(at.ahead, height - at.up - floor);
    const slope = Math.atan(ground(at.ahead + 0.1, 0) - ground(at.ahead - 0.1, 0));
    hip.rotation.set(angles.hip - b.pelvis.rotation.x, -b.pelvis.rotation.y, -b.pelvis.rotation.z);
    knee.rotation.x = angles.knee;
    ankle.rotation.x = at.pitch - slope - angles.hip - angles.knee;
  }

  // Los brazos van al contrario que las piernas. De salida están abiertos: primero se bajan.
  const swing = lerp(0.36, 0.75, s.run) * s.move;
  const elbow = lerp(0.2, 1.45, s.run) + 0.12 * s.move;
  for (const [shoulder, arm, hand, side] of [
    [b.hombroI, b.codoI, b.muñecaI, 1],
    [b.hombroD, b.codoD, b.muñecaD, -1],
  ] as const) {
    const w = wave * side;
    shoulder.rotation.set(swing * w - lerp(0, 0.1, s.run) + 0.03, 0, -side * lerp(0.63, 0.58, s.run), "XZY");
    // El codo es una bisagra: dobla sobre un eje perpendicular al brazo, algo girado hacia dentro.
    axis.set(Math.cos(OPEN), side * Math.sin(OPEN), 0);
    arm.quaternion.setFromAxisAngle(axis, -elbow - 0.2 * swing * (1 - w));
    axis.set(side * Math.sin(OPEN), -Math.cos(OPEN), 0);
    arm.quaternion.premultiply(twist.setFromAxisAngle(axis, side * lerp(0.12, 0.3, s.run)));
    hand.rotation.set(-0.08, 0, -side * 0.05);
  }
}
