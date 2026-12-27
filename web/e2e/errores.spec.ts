import type { Page } from "@playwright/test";
import { button, canvas3d, expect, in3d, saveFromCadastre, TILE, test, treesBox } from "./ayuda";

const REF = "18142A01800047";
const fail = (page: Page, url: string | RegExp, detail: string) =>
  page.route(url, (r) => r.fulfill({ status: 502, json: { detail } }));

test("sin servidor lo dice y se puede reintentar", async ({ page }) => {
  await page.route("**/api/parcels", (r) => r.abort());
  await page.goto("/");
  await expect(page.getByRole("alert")).toContainText("No hay conexión");
  await page.unroute("**/api/parcels");
  await button(page, "Reintentar").click();
  await expect(button(page, "Dibujar parcela")).toBeVisible();
});

test("si no se puede guardar, el dibujo sigue ahí", async ({ page }, info) => {
  await page.route("**/api/parcels", (r) => (r.request().method() === "POST" ? r.abort() : r.fallback()));
  await page.goto("/");
  await page.getByRole("combobox").fill(REF);
  await page.getByRole("option").first().click();
  await page.getByLabel("Nombre").fill(`Guardada ${info.project.name}`);
  await button(page, "Guardar").click();
  await expect(page.getByRole("alert")).toContainText("No hay conexión");
  await page.unroute("**/api/parcels");
  await button(page, "Guardar").click();
  await expect(button(page, "Ver en 3D")).toBeVisible();
});

test("si falla el relieve o la foto, se explica y se reintenta", async ({ page }, info) => {
  await saveFromCadastre(page, REF, `Fallos ${info.project.name}`);
  await expect(page.getByText("Pendiente media")).toBeVisible();
  const panel = page.locator(".scene .panel");

  await fail(page, /\/terrain\/\w+$/, "Sin relieve");
  await button(page, "Ver en 3D").click();
  await expect(panel.getByRole("alert")).toHaveText("Sin relieve");
  await page.unroute(/\/terrain\/\w+$/);

  await fail(page, /\/ortho\//, "Sin foto");
  await button(page, "Reintentar").click();
  await expect(panel.getByRole("alert")).toHaveText("Sin foto");
  await expect(page.locator(".scene.is-visible")).toBeAttached(); // el relieve se ve igual
  await page.unroute(/\/ortho\//);

  await button(page, "Reintentar").click();
  await in3d(page);
  await expect(panel.getByRole("alert")).toHaveCount(0);
});

test("si fallan los árboles, el terreno se ve igual y se pueden volver a buscar", async ({ page }, info) => {
  await saveFromCadastre(page, REF, `Sin árboles ${info.project.name}`);
  await fail(page, /\/trees$/, "Sin árboles");
  await button(page, "Ver en 3D").click();
  await in3d(page);
  await expect(page.locator(".trees").getByRole("alert")).toHaveText("Sin árboles");
  await page.unroute(/\/trees$/);
  await button(page, "Buscar los árboles otra vez").click();
  await expect(treesBox(page)).toBeChecked();
});

test("si no se guarda una corrección, se avisa y se puede guardar otra vez", async ({ page }, info) => {
  await saveFromCadastre(page, REF, `Sin guardar ${info.project.name}`);
  await button(page, "Ver en 3D").click();
  await in3d(page);
  await button(page, "Corregir árboles").click();
  await fail(page, /\/trees\/edits$/, "Disco lleno");
  await button(page, "Zona").click();
  const { width = 0, height = 0 } = (await canvas3d(page).boundingBox()) ?? {};
  await page.mouse.move(width / 2 - 60, height / 2 - 40);
  await page.mouse.down();
  await page.mouse.move(width / 2 + 60, height / 2 + 60, { steps: 3 });
  await page.mouse.up();
  await page.keyboard.press("Delete");
  await expect(page.getByRole("alert")).toContainText("Disco lleno");
  await page.unroute(/\/trees\/edits$/);
  await button(page, "Guardar otra vez").click();
  await expect(page.getByText("Cambios guardados.")).toBeVisible();
});

test("si el IGN no sirve el mapa, avisa y se recupera", async ({ page }) => {
  let up = false;
  let last = Date.now();
  await page.route("https://www.ign.es/**", (r) => {
    last = Date.now();
    return up ? r.fulfill({ body: TILE, contentType: "image/png" }) : r.abort();
  });
  await page.goto("/");
  const notice = page.getByText("El mapa del IGN no llega.");
  await expect(notice).toBeVisible();
  // Sin teselas en camino: si no, el mapa podría recuperarse solo antes de pulsar.
  await expect.poll(() => Date.now() - last).toBeGreaterThan(1000);
  await expect(notice).toBeVisible();
  up = true;
  await button(page, "Reintentar").click();
  await expect(notice).toHaveCount(0);
  await expect.poll(() => Date.now() - last).toBeGreaterThan(1000);
  await expect(notice).toHaveCount(0);
});

test("si el móvil retira la gráfica y la devuelve, el terreno vuelve", async ({ page }, info) => {
  await saveFromCadastre(page, REF, `Gráfica ${info.project.name}`);
  await button(page, "Ver en 3D").click();
  await in3d(page);
  await canvas3d(page).evaluate(async (c) => {
    const lose = (c as HTMLCanvasElement).getContext("webgl2")?.getExtension("WEBGL_lose_context");
    lose?.loseContext();
    await new Promise((r) => setTimeout(r, 300));
    lose?.restoreContext();
  });
  await expect.poll(async () => (await canvas3d(page).screenshot()).length).toBeGreaterThan(60_000);
});

test("sin gráficos 3D la lista sigue funcionando", async ({ page }) => {
  await page.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      kind: string,
      ...rest: unknown[]
    ) {
      return kind.includes("webgl") ? null : (real as (...a: unknown[]) => unknown).call(this, kind, ...rest);
    } as typeof real;
  });
  await page.goto("/");
  await expect(page.getByRole("alert")).toContainText("no puede dibujar el mapa");
  await expect(page.getByRole("heading", { name: "Parcelas" })).toBeVisible();
});
