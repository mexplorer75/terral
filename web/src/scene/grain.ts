import type { WebGLProgramParametersWithUniforms } from "three";

/**
 * Grano de tierra que aparece al acercarse al suelo. La foto tiene 25 cm por píxel y a pie se vería como un borrón: el
 * color es el suyo; el detalle más fino es inventado.
 */
export function grain(shader: WebGLProgramParametersWithUniforms) {
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", "#include <common>\nvarying vec2 vSpot;")
    .replace("#include <begin_vertex>", "#include <begin_vertex>\nvSpot = position.xz;");
  shader.fragmentShader = shader.fragmentShader
    .replace(
      "#include <common>",
      `#include <common>
varying vec2 vSpot;
float dot2(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float speck(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(dot2(i), dot2(i + vec2(1, 0)), f.x), mix(dot2(i + vec2(0, 1)), dot2(i + vec2(1, 1)), f.x), f.y) - 0.5;
}`,
    )
    .replace(
      "#include <map_fragment>",
      `#include <map_fragment>
float away = length(vViewPosition);
if (away < 45.0) {
  // Cada tamaño se apaga cuando ya no llega a un píxel: si no, parpadearía.
  float px = max(length(dFdx(vSpot)), length(dFdy(vSpot)));
  mat2 turn = mat2(0.8, 0.6, -0.6, 0.8);
  float g = 0.0;
  g += 0.45 * speck(vSpot * 2.3) * smoothstep(0.4, 0.1, px);
  g += 0.55 * speck(turn * vSpot * 9.0) * smoothstep(0.1, 0.03, px);
  g += 0.6 * speck(vSpot * 31.0) * smoothstep(0.03, 0.008, px);
  g += 0.45 * speck(turn * vSpot * 90.0) * smoothstep(0.01, 0.003, px);
  diffuseColor.rgb *= 1.0 + g * 0.95 * smoothstep(45.0, 12.0, away);
}`,
    );
}
