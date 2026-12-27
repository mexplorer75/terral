import type { MeshLambertMaterial } from "three";

/** Metros de la cámara a quien camina; negativo, si la cámara son sus ojos. Con 0 las hojas no se apartan. */
export const peek = { value: 0 };

/** Abre un hueco en las hojas que quedan entre la cámara y quien camina, con el borde deshilachado. */
export function parting(material: MeshLambertMaterial) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.peek = peek;
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float peek;")
      .replace(
        "#include <clipping_planes_fragment>",
        `#include <clipping_planes_fragment>
float torn = fract(sin(dot(floor(gl_FragCoord.xy / 2.0), vec2(12.9898, 78.233))) * 43758.5453);
if (peek < 0.0 && length(vViewPosition) < 1.3 + 0.7 * torn) discard;
if (peek > 0.0 && vViewPosition.z < peek + 0.35) {
  // La cámara mira a la cabeza: el cuerpo cuelga del centro de la pantalla.
  vec2 body = -vViewPosition.xy * peek / max(vViewPosition.z, 0.05);
  float out2 = length((body + vec2(0.0, 0.5)) / vec2(0.85, 1.5));
  if (out2 < 1.0 + 0.45 * torn) discard;
}`,
      );
  };
  return material;
}
