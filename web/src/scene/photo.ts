import { CanvasTexture, SRGBColorSpace } from "three";
import type { SceneXZ } from "../geo/frame";
import type { Grid } from "./heightField";

// La foto grande ocupa unos 90 MB en la gráfica: en móviles y tabletas se reduce a la mitad de lado.
const maxSide = () => (matchMedia("(pointer: coarse)").matches ? 2048 : 4096);

/** Textura del terreno: la foto, con lo que queda fuera de la parcela atenuado. */
export async function photoTexture(photo: Blob, grid: Grid, ring: SceneXZ[], limit: number) {
  const image = await createImageBitmap(photo);
  const scale = Math.min(1, Math.min(maxSide(), limit) / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  const g = canvas.getContext("2d");
  if (!g) throw new Error("El navegador no ha podido preparar la foto.");
  g.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();

  g.scale(canvas.width / ((grid.cols - 1) * grid.step), canvas.height / ((grid.rows - 1) * grid.step));
  g.translate(-grid.x0, -grid.z0);
  g.beginPath();
  g.rect(grid.x0, grid.z0, (grid.cols - 1) * grid.step, (grid.rows - 1) * grid.step);
  for (const [i, [x, z]] of ring.entries()) i ? g.lineTo(x, z) : g.moveTo(x, z);
  g.closePath();
  g.fillStyle = "rgb(214 222 236 / 0.26)";
  g.fill("evenodd");

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}
