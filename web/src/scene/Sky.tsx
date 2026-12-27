import { BackSide, Color } from "three";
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
varying vec3 dir;
void main() {
  vec3 d = normalize(dir);
  vec3 c = mix(horizon, zenith, pow(clamp(d.y, 0.0, 1.0), 0.6));
  c = mix(c, below, smoothstep(0.0, -0.5, d.y));
  float s = max(dot(d, sun), 0.0);
  c += vec3(1.0, 0.93, 0.8) * (0.22 * pow(s, 12.0) + smoothstep(0.9994, 0.9998, s));
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`;

const uniforms = {
  zenith: { value: new Color("#5f9ad8") },
  horizon: { value: new Color("#e9f0f6") },
  below: { value: new Color("#c3cfdf") },
  sun: { value: SUN },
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
