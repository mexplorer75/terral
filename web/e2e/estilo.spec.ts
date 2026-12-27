import type { Page } from "@playwright/test";
import { button, canvas3d, expect, in3d, saveFromCadastre, test, treesBox } from "./ayuda";

const REF = "18142A01800047";
const drawing = (page: Page) => page.getByRole("radio", { name: "Dibujo" });
const photo = (page: Page) => page.getByRole("radio", { name: "Foto", exact: true });

/** Colores distintos que hay en un trozo de la escena: en el dibujo son pocos. */
async function colors(page: Page) {
  const box = await canvas3d(page).boundingBox();
  if (!box) throw new Error("no hay escena");
  const clip = {
    x: box.width * 0.35,
    y: box.height * 0.5,
    width: box.width * 0.3,
    height: box.height * 0.15,
  };
  const png = (await page.screenshot({ clip })).toString("base64");
  return page.evaluate(async (data) => {
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
    const g = new OffscreenCanvas(image.width, image.height).getContext("2d");
    if (!g) throw new Error("sin lienzo");
    g.drawImage(image, 0, 0);
    const { data: d } = g.getImageData(0, 0, image.width, image.height);
    const count = new Map<number, number>();
    for (let i = 0; i < d.length; i += 4) {
      const key = ((d[i] as number) << 16) | ((d[i + 1] as number) << 8) | (d[i + 2] as number);
      count.set(key, (count.get(key) ?? 0) + 1);
    }
    // Parte de la imagen que cubren los ocho colores más repetidos.
    const top = [...count.values()].sort((a, b) => b - a).slice(0, 8);
    return top.reduce((a, b) => a + b, 0) / (d.length / 4);
  }, png);
}

test("pasar de foto a dibujo y volver, y que se recuerde", async ({ page }, info) => {
  test.setTimeout(90_000);
  await saveFromCadastre(page, REF, `Estilo ${info.project.name}`);
  await button(page, "Ver en 3D").click();
  await in3d(page);
  await expect(treesBox(page)).toBeVisible();
  await expect(photo(page)).toBeChecked();
  const before = await colors(page);

  await page.locator(".style label", { hasText: "Dibujo" }).click();
  await in3d(page);
  await expect.poll(() => colors(page)).toBeGreaterThan(Math.max(0.4, before * 1.5));
  await page.screenshot({ path: `e2e/capturas/${info.project.name}-dibujo.png` });

  // Se puede caminar por el dibujo.
  await button(page, "Caminar").click();
  await expect(button(page, "Ver con sus ojos")).toBeVisible();
  await page.screenshot({ path: `e2e/capturas/${info.project.name}-dibujo-paseo.png` });
  await button(page, "Dejar de caminar").click();

  await page.reload();
  await in3d(page);
  await expect(drawing(page)).toBeChecked();
  await expect.poll(() => colors(page)).toBeGreaterThan(0.4);

  await page.locator(".style label", { hasText: "Foto" }).click();
  await expect.poll(() => colors(page)).toBeLessThan(before + 0.15);
});

test("sin foto, el dibujo se ve igual y se puede volver a pedir", async ({ page }, info) => {
  await page.addInitScript(() => localStorage.setItem("terral.estilo", "dibujo"));
  await saveFromCadastre(page, REF, `Estilo sin foto ${info.project.name}`);
  let broken = true;
  await page.route(/\/api\/parcels\/\d+\/ortho/, (r) => (broken ? r.fulfill({ status: 502 }) : r.fallback()));
  await button(page, "Ver en 3D").click();
  await in3d(page);
  const again = page.locator(".scene").getByRole("button", { name: /otra vez|Reintentar/ });
  await expect(again.first()).toBeVisible();
  await expect(drawing(page)).toBeChecked();
  broken = false;
  await again.first().click();
  await expect(treesBox(page)).toBeVisible();
  await in3d(page);
  await expect(drawing(page)).toBeChecked();
});
