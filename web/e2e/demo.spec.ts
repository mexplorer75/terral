import type { Page } from "@playwright/test";
import { button, canvas3d, expect, in3d, test, treesBox } from "./ayuda";

const FARMS = [
  { name: "Finca en ladera, Granada", trees: "308", built: 4 },
  { name: "Olivar, Córdoba", trees: "418", built: 0 },
  { name: "Campo en Menorca", trees: "196", built: 0 },
] as const;

/** Anota las llamadas a la API: en la demo no puede haber ninguna. */
function watch(page: Page) {
  const calls: string[] = [];
  page.on("request", (r) => {
    if (new URL(r.url()).pathname.startsWith("/api")) calls.push(r.url());
  });
  return calls;
}

async function open(page: Page, name: string) {
  await page.getByRole("button", { name: new RegExp(`^${name}`) }).click();
  await expect(page.getByText("Pendiente media")).toBeVisible();
  await button(page, "Ver en 3D").click();
  await in3d(page);
}

test("las fincas de ejemplo se abren sin servidor", async ({ page }) => {
  const calls = watch(page);
  await page.goto("/");
  await expect(page.getByRole("combobox")).toHaveCount(0);
  await expect(button(page, "Dibujar parcela")).toHaveCount(0);
  for (const { name, trees, built } of FARMS) {
    await open(page, name);
    await expect(treesBox(page)).toBeChecked();
    await expect(page.getByText(`${trees} árboles`)).toBeVisible();
    await expect(button(page, built ? `Finca (${built})` : "Finca")).toBeVisible();
    // El terreno está dibujado: un lienzo vacío pesa muy poco.
    expect((await canvas3d(page).screenshot()).length).toBeGreaterThan(60_000);
    await button(page, "Volver al mapa").click();
    await expect(button(page, "Borrar")).toHaveCount(0);
    await button(page, "Todas las parcelas").click();
  }
  expect(calls).toEqual([]);
});

test("los cambios se guardan en el navegador de cada uno y se pueden deshacer", async ({
  page,
  browser,
  isMobile,
}, info) => {
  const calls = watch(page);
  const [{ name }] = FARMS;
  await page.goto("/");
  await open(page, name);
  const { width = 0, height = 0 } = (await canvas3d(page).boundingBox()) ?? {};
  const tap = (dx: number, dy: number) =>
    isMobile
      ? page.touchscreen.tap(width / 2 + dx, height * 0.52 + dy)
      : page.mouse.click(width / 2 + dx, height * 0.52 + dy);

  await button(page, "Finca (4)").click();
  await button(page, "Caseta").click();
  await tap(-20, 0);
  await expect(page.getByText("Cambios guardados")).toBeVisible();
  await button(page, "Listo").click();
  await button(page, "Hecho").click();

  await button(page, "Corregir árboles").click();
  await tap(10, 10);
  await button(page, "Quitar árbol").click();
  await expect(page.getByText("Cambios guardados")).toBeVisible();
  await button(page, "Hecho").click();
  const trees = await page.locator(".check", { hasText: "árboles" }).innerText();
  expect(trees).not.toContain("308");

  await button(page, "Sensores").click();
  await button(page, "Añadir sensor").click();
  await tap(0, 0);
  await page.getByLabel("Nombre").fill("Riego");
  await button(page, "Guardar").click();
  await expect(page.getByText("Sin lecturas: en la demo")).toBeVisible();
  await expect(button(page, "Crear otra clave")).toHaveCount(0);

  await page.reload();
  await in3d(page);
  await expect(page.getByText(trees.trim())).toBeVisible();
  await expect(button(page, "Finca (5)")).toBeVisible();
  await expect(button(page, "Sensores (1)")).toBeVisible();
  await page.screenshot({ path: `e2e/capturas/${info.project.name}-demo-3d.png` });

  // Otra persona, en otro navegador, ve el ejemplo intacto.
  const other = await browser.newContext();
  const visitor = await other.newPage();
  await visitor.goto(page.url());
  await in3d(visitor);
  await expect(visitor.getByText("308 árboles")).toBeVisible();
  await expect(button(visitor, "Finca (4)")).toBeVisible();
  await other.close();

  await button(page, "Volver al mapa").click();
  await button(page, "Todas las parcelas").click();
  await page.screenshot({ path: `e2e/capturas/${info.project.name}-demo.png` });
  await button(page, "Empezar de nuevo").click();
  await button(page, "Borrar cambios").click();
  await expect(page.getByText("Las fincas están como al principio.")).toBeVisible();
  await open(page, name);
  await expect(page.getByText("308 árboles")).toBeVisible();
  await expect(button(page, "Finca (4)")).toBeVisible();
  expect(calls).toEqual([]);
});

test("si el navegador no deja guardar, se dice; se puede caminar, volar y leer la guía", async ({
  page,
  isMobile,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem("terral.demo.1.farm.2", "{roto");
    Storage.prototype.setItem = () => {
      throw new DOMException("lleno", "QuotaExceededError");
    };
  });
  await page.goto("/");
  await button(page, "Cómo funciona").click();
  const guide = page.getByRole("dialog", { name: "Cómo funciona" });
  await expect(guide.getByText("Ver una parcela")).toBeVisible();
  await expect(guide.getByText("Dibujar una parcela")).toHaveCount(0);
  await button(page, "Cerrar").click();

  await open(page, "Olivar, Córdoba");
  await button(page, "Finca").click();
  await button(page, "Caseta").click();
  const box = await canvas3d(page).boundingBox();
  const [x, y] = [(box?.width ?? 0) / 2, (box?.height ?? 0) * 0.52];
  if (isMobile) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
  await expect(page.getByRole("alert")).toContainText("no deja guardar");
  await button(page, "Quitar caseta").click();
  await button(page, "Hecho").click();

  await button(page, "Caminar").click();
  await expect(button(page, "Ver con sus ojos")).toBeVisible();
  await button(page, "Pájaro").click();
  await expect(button(page, "Dejar de volar")).toBeVisible();
});
