import type { Material, WebGLProgramParametersWithUniforms } from "three";

/*
 * Estilo dibujo. Es un interruptor que comparten todos los materiales: cambiar de foto a dibujo no rehace la escena.
 * El contorno se añade después, en `Ink.tsx`.
 */

/** 1, dibujo; 0, foto. */
export const comic = { value: 0 };

type Shader = WebGLProgramParametersWithUniforms;
export type Patch = (shader: Shader) => void;

/** Colores lisos y sombra de un solo tono. `flat` es el color, `lit` va de 0 (sombra) a 1 (sol). */
const TWO_TONES = `
if (comic > 0.5) {
  const vec3 grey = vec3(0.2126, 0.7152, 0.0722);
  vec3 flatColor = diffuseColor.rgb;
  float sun = dot(reflectedLight.directDiffuse, grey) / max(dot(flatColor, grey), 1e-4);
  float lit = smoothstep(0.17, 0.2, sun);
  // Algo más vivos que en la foto.
  flatColor = max(mix(vec3(dot(flatColor, grey)), flatColor, 1.3), 0.0);
  outgoingLight = flatColor * mix(vec3(0.5, 0.53, 0.74), vec3(1.12, 1.1, 1.02), lit);
}`;

/** Prepara un material para los dos estilos. `name` distingue los que llevan además un cambio propio. */
export function inked<M extends Material>(material: M, name = "", patch?: Patch): M {
  material.onBeforeCompile = (shader) => {
    patch?.(shader);
    shader.uniforms.comic = comic;
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float comic;")
      .replace("#include <opaque_fragment>", `${TWO_TONES}\n#include <opaque_fragment>`);
  };
  // Three.js reconoce los programas por el texto de la función, y aquí es siempre el mismo.
  material.customProgramCacheKey = () => `comic-${name}`;
  return material;
}

/** Añade al programa la posición en el suelo, en metros. */
export function withSpot(shader: Shader) {
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", "#include <common>\nvarying vec2 vSpot;")
    .replace(
      "#include <begin_vertex>",
      "#include <begin_vertex>\nvSpot = (modelMatrix * vec4(position, 1.0)).xz;",
    );
  shader.fragmentShader = shader.fragmentShader.replace(
    "#include <common>",
    "#include <common>\nvarying vec2 vSpot;",
  );
}

/** Agua lisa con unos trazos blancos. */
export const waves: Patch = (shader) => {
  withSpot(shader);
  shader.fragmentShader = shader.fragmentShader.replace(
    "#include <color_fragment>",
    `#include <color_fragment>
if (comic > 0.5) {
  diffuseColor.rgb = vec3(0.09, 0.42, 0.52);
  // Rayas horizontales onduladas, cortadas en tramos que no coinciden de una fila a otra.
  float row = vSpot.y / 1.7 + 0.12 * sin(vSpot.x * 1.3);
  float line = abs(fract(row) - 0.5);
  float dash = sin(vSpot.x * 0.9 + floor(row) * 2.4) + 0.6 * sin(vSpot.x * 0.37 + floor(row) * 5.1);
  float px = fwidth(row);
  float stroke = (1.0 - smoothstep(0.035, 0.035 + px * 1.5, line)) * step(0.75, dash);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.82, 0.93, 0.93), stroke * smoothstep(0.5, 0.15, px));
}`,
  );
};

/** Camino de un color, con el borde repasado. */
export const lane: Patch = (shader) => {
  shader.fragmentShader = shader.fragmentShader.replace(
    "#include <map_fragment>",
    `#include <map_fragment>
if (comic > 0.5) {
  float side = min(vMapUv.x, 1.0 - vMapUv.x);
  float hem = sampledDiffuseColor.a;
  diffuseColor = vec4(diffuse * textureLod(map, vMapUv, 7.0).rgb * 1.12, step(0.3, hem));
  if (hem < 0.8 || side < 0.012) diffuseColor.rgb *= 0.3;
}`,
  );
};
