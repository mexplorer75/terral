import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import {
  DepthTexture,
  Mesh,
  OrthographicCamera,
  type PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  SRGBColorSpace,
  UnsignedIntType,
  Vector2,
  WebGLRenderTarget,
} from "three";
import { comic } from "./comic";

const vertexShader = `
varying vec2 at;
void main() {
  at = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

/*
 * El inverso de la distancia cambia de forma pareja a lo largo de un plano. Donde deja de hacerlo hay un canto o el borde
 * de algo: ahí va la tinta. Dividido por lo que abarca un píxel, da cuánto cambia la inclinación, a cualquier distancia.
 */
const fragmentShader = `
uniform sampler2D picture;
uniform sampler2D depth;
uniform vec2 texel;
uniform float width;
uniform float angle;
uniform vec2 range;
varying vec2 at;

float nearness(vec2 p) {
  return mix(1.0 / range.x, 1.0 / range.y, texture2D(depth, p).r);
}
float along(vec2 p, vec2 d, float c) {
  float a = nearness(p + d) - c;
  float b = nearness(p - d) - c;
  // En una ladera vista de refilón cualquier arruga parece un canto: ahí se pide más.
  return abs(a + b) / (1.0 + 0.8 * min(abs(a), abs(b)) / (width * angle * c));
}
float bend(vec2 p, float w, float c) {
  vec2 d = texel * w;
  return max(along(p, vec2(d.x, 0.0), c), along(p, vec2(0.0, d.y), c)) / (w * angle);
}
void main() {
  vec4 color = texture2D(picture, at);
  float c = nearness(at);
  float near = c;
  for (int i = 0; i < 4; i++) {
    vec2 o = vec2(i == 0 ? 1.0 : i == 1 ? -1.0 : 0.0, i == 2 ? 1.0 : i == 3 ? -1.0 : 0.0);
    near = max(near, nearness(at + o * texel * width));
  }
  float far = 1.0 / near;
  // De lejos la línea se afina y se aclara: si no, los árboles serían una mancha negra.
  // Promediar con los píxeles de al lado quita los dientes de sierra.
  // Casi toda la imagen es lisa: ahí basta con mirar una vez.
  float ink = smoothstep(1.0, 2.2, bend(at, width, c) / near) * 2.0;
  bool plain = bend(at, width + 1.0, c) < 0.4 * near;
  for (int i = 0; i < 4 && !plain; i++) {
    vec2 p = at + texel * vec2(i < 2 ? -1.0 : 1.0, i == 0 || i == 2 ? -1.0 : 1.0) * 0.75;
    ink += smoothstep(1.0, 2.2, bend(p, width, nearness(p)) / near);
  }
  ink = min(1.0, ink / 5.0) * mix(0.9, 0.35, smoothstep(60.0, 700.0, far));
  gl_FragColor = vec4(mix(color.rgb, vec3(0.016, 0.017, 0.035), ink), 1.0);
  #include <colorspace_fragment>
}`;

/** Contorno de tinta. Mientras está, la escena se pinta aparte y se repasa antes de enseñarla. */
export function Ink() {
  const gl = useThree((s) => s.gl);
  const size = useThree((s) => s.size);
  const dpr = useThree((s) => s.viewport.dpr);
  const invalidate = useThree((s) => s.invalidate);

  const pass = useMemo(() => {
    const target = new WebGLRenderTarget(1, 1, {
      samples: matchMedia("(pointer: coarse)").matches ? 2 : 4,
      depthTexture: new DepthTexture(1, 1, UnsignedIntType),
    });
    target.texture.colorSpace = SRGBColorSpace;
    const material = new ShaderMaterial({
      vertexShader,
      fragmentShader,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        picture: { value: target.texture },
        depth: { value: target.depthTexture },
        texel: { value: new Vector2() },
        range: { value: new Vector2() },
        width: { value: 1 },
        angle: { value: 1 },
      },
    });
    const sheet = new Mesh(new PlaneGeometry(2, 2), material);
    sheet.frustumCulled = false;
    const scene = new Scene();
    scene.add(sheet);
    return { target, material, sheet, scene, camera: new OrthographicCamera() };
  }, []);

  useEffect(() => {
    comic.value = 1;
    invalidate();
    return () => {
      comic.value = 0;
      pass.target.depthTexture?.dispose();
      pass.target.dispose();
      pass.material.dispose();
      pass.sheet.geometry.dispose();
      invalidate();
    };
  }, [pass, invalidate]);

  useEffect(() => {
    const full = gl.getDrawingBufferSize(new Vector2());
    pass.target.setSize(full.x, full.y);
    pass.material.uniforms.texel?.value.set(1 / full.x, 1 / full.y);
    invalidate();
    // `size` y `dpr` cambian con la ventana.
  }, [gl, pass, invalidate, size, dpr]);

  // Con prioridad, React Three Fiber deja de pintar por su cuenta.
  useFrame(({ scene, camera }) => {
    const lens = camera as PerspectiveCamera;
    const { uniforms: u } = pass.material;
    if (u.range && u.angle && u.width) {
      u.range.value.set(lens.near, lens.far);
      u.angle.value = (2 * Math.tan((lens.fov * Math.PI) / 360)) / pass.target.height;
      u.width.value = Math.max(1, dpr * 0.9);
    }
    gl.setRenderTarget(pass.target);
    gl.render(scene, camera);
    gl.setRenderTarget(null);
    gl.render(pass.scene, pass.camera);
  }, 1);
  return null;
}
