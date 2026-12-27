import { BufferAttribute, type BufferGeometry, Color } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

/** Da un color liso a una pieza y la deja lista para unirla con otras. */
export function paint(g: BufferGeometry, color: string) {
  const flat = g.index ? g.toNonIndexed() : g;
  if (flat !== g) g.dispose();
  flat.deleteAttribute("uv");
  const c = new Color(color);
  const n = flat.getAttribute("position").count;
  const data = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(data, i * 3);
  flat.setAttribute("color", new BufferAttribute(data, 3));
  return flat;
}

/** Une piezas pintadas en una sola geometría y suelta las sueltas. */
export function join(parts: BufferGeometry[]) {
  const merged = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return merged;
}
