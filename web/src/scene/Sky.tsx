import { BackSide, Color } from "three";
import { comic } from "./comic";
import { SUN } from "./sun";

const vertexShader = `
varying vec3 dir;
void main() {
  dir = position;
  // Siempre alrededor de la cámara y detrás de todo, por lejos que esté.
  gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0)).xyww;
}`;

const fragmentShader = `
uniform vec3 zenith;
uniform vec3 horizon;
uniform vec3 below;
uniform vec3 sun;
uniform float comic;
varying vec3 dir;

/** Una nube de viñeta: tres círculos sobre una base recta. Todo en radianes alrededor de quien mira. */
float cloud(vec2 p, vec2 at, float size) {
  vec2 q = vec2(mod(p.x - at.x + 3.14159, 6.28318) - 3.14159, p.y - at.y) / size;
  float d = min(length(q - vec2(-0.75, 0.0)) - 0.48, min(length(q - vec2(0.0, 0.18)) - 0.72, length(q - vec2(0.82, -0.02)) - 0.44));
  return max(d, -q.y - 0.22) * size;
}
vec3 drawing(vec3 d) {
  vec3 c = vec3(0.74, 0.87, 0.92);
  c = mix(c, vec3(0.52, 0.77, 0.9), step(0.07, d.y));
  c = mix(c, vec3(0.35, 0.65, 0.85), step(0.26, d.y));
  c = mix(c, vec3(0.24, 0.54, 0.79), step(0.55, d.y));
  float s = acos(clamp(dot(d, sun), -1.0, 1.0));
  c = mix(c, vec3(1.0, 0.95, 0.72), 1.0 - smoothstep(0.075, 0.077, s));
  c = mix(c, vec3(1.0, 0.86, 0.38), 1.0 - smoothstep(0.052, 0.054, s));
  vec2 p = vec2(atan(d.x, d.z), asin(clamp(d.y, -1.0, 1.0)));
  float n = 1e3;
  for (int i = 0; i < 9; i++) {
    float k = float(i);
    n = min(n, cloud(p, vec2(k * 0.7 + 0.35 * sin(k * 4.1), 0.2 + 0.09 * sin(k * 2.7)), 0.065 + 0.03 * sin(k * 5.3)));
  }
  float px = fwidth(p.y) + 1e-4;
  c = mix(c, vec3(0.08, 0.13, 0.24), 0.75 * (1.0 - smoothstep(0.0, px, n - px * 1.2)));
  return mix(c, vec3(0.97, 0.98, 1.0), 1.0 - smoothstep(-px, 0.0, n));
}
void main() {
  vec3 d = normalize(dir);
  vec3 c = mix(horizon, zenith, pow(clamp(d.y, 0.0, 1.0), 0.6));
  c = mix(c, below, smoothstep(0.0, -0.5, d.y));
  float s = max(dot(d, sun), 0.0);
  c += vec3(1.0, 0.93, 0.8) * (0.22 * pow(s, 12.0) + smoothstep(0.9994, 0.9998, s));
  if (comic > 0.5) c = drawing(d);
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`;

const uniforms = {
  zenith: { value: new Color("#5f9ad8") },
  horizon: { value: new Color("#e9f0f6") },
  below: { value: new Color("#c3cfdf") },
  sun: { value: SUN },
  comic,
};

/** Cielo despejado. Bajo el horizonte sigue la calima: el terreno es un bloque y no hay mundo alrededor. */
export function Sky() {
  return (
    <mesh renderOrder={-1} frustumCulled={false}>
      <sphereGeometry args={[1, 32, 24]} />
      <shaderMaterial
        args={[{ uniforms, vertexShader, fragmentShader, side: BackSide, depthWrite: false }]}
      />
    </mesh>
  );
}
