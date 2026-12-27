import type { Page } from "@playwright/test";
import { button, canvas3d, expect, in3d, saveFromCadastre, steady, test } from "./ayuda";

const REF = "18142A01800047";

/** Abre el alta de un sensor y da un punto de dentro de la parcela que el panel no tapa. */
async function startNew(page: Page, isMobile: boolean) {
  await button(page, "Ver en 3D").click();
  await in3d(page);
  await button(page, "Sensores").click();
  await button(page, "Añadir sensor").click();
  const { width = 0, height = 0 } = (await canvas3d(page).boundingBox()) ?? {};
  const tap = (x: number, y: number) => (isMobile ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));
  return { tap, x: width / 2, y: height / 2, width };
}

test("colocar un sensor, recibir una lectura de verdad, moverlo y borrarlo", async ({
  page,
  isMobile,
}, info) => {
  test.setTimeout(90_000);
  await saveFromCadastre(page, REF, `Sensores ${info.project.name}`);
  const [parcel] = page.url().match(/\d+(?=&|$)/) ?? [];
  const list = async () => (await page.request.get(`/api/parcels/${parcel}/sensors`)).json();
  const { tap, x, y, width } = await startNew(page, isMobile);

  await tap(width * 0.9, y + 60);
  await expect(page.getByText("Eso queda fuera de la linde")).toBeVisible();
  await page.getByLabel("Qué mide").selectOption("humedad_suelo");
  await page.getByLabel("Nombre").fill("Bancal alto");
  await expect(button(page, "Guardar")).toBeDisabled(); // aún no tiene sitio
  await tap(x, y);
  const here = page.locator('.tag[data-post="nuevo"] span');
  await expect(here).toBeVisible();
  // La etiqueta sale encima del punto tocado y el panel no la tapa.
  const tag = await here.boundingBox();
  expect(Math.abs((tag?.x ?? 0) + (tag?.width ?? 0) / 2 - x)).toBeLessThan(6);
  expect(tag?.y).toBeLessThan(y);
  if (isMobile) expect((await page.locator(".sensors").boundingBox())?.y).toBeGreaterThan(y + 10);
  await page.screenshot({ path: `e2e/capturas/${info.project.name}-sensor-nuevo.png` });
  await button(page, "Guardar").click();

  const text = await page.locator(".command").innerText();
  await page.keyboard.press("Escape"); // la clave no se pierde por una tecla
  await expect(page.locator(".command")).toBeVisible();
  await page.screenshot({ path: `e2e/capturas/${info.project.name}-sensor-clave.png` });
  await button(page, "Ya la he guardado").click();
  await expect(page.getByText("el aparato aún no ha enviado ninguna")).toBeVisible();
  const label = page.locator("button.tag");
  await expect(label).toHaveAccessibleName(/Bancal alto\s*Sin lecturas/);

  // El aparato envía justo lo que dice la orden, y llega a la pantalla sin recargar.
  const url = text.match(/http\S+/)?.[0] ?? "";
  const key = text.match(/Bearer ([^"]+)/)?.[1];
  const post = (k = key) =>
    page.request.post(url, {
      headers: { Authorization: `Bearer ${k}` },
      data: { readings: [{ value: 31.4 }] },
    });
  expect((await post("otra")).status()).toBe(401);
  expect((await post()).status()).toBe(200);
  await expect(label).toHaveAccessibleName(/31,4 %/, { timeout: 25_000 });
  await expect(page.locator(".sensors .facts")).toContainText("31,4 %");
  await page.screenshot({ path: `e2e/capturas/${info.project.name}-sensor-ficha.png` });

  await page.reload();
  await in3d(page);
  await label.locator("span").click();
  const [before] = await list();
  await button(page, "Editar").click();
  await tap(x + 25, y + 15);
  await page.getByLabel("Nombre").fill("Bancal bajo");
  await button(page, "Guardar").click();
  await expect(page.getByRole("heading", { name: "Bancal bajo" })).toBeVisible();
  const [after] = await list();
  expect(after.x).toBeGreaterThan(before.x + 1);
  expect(after.last.value).toBe(31.4);

  // Tocar o arrastrar con la ficha abierta no mueve el sensor.
  await tap(x - 30, y);
  await steady(page);
  expect((await list())[0]).toEqual(after);

  await button(page, "Borrar").click();
  await page.locator(".confirm .danger").click();
  await expect(label).toHaveCount(0);
  await expect(page.getByText("Coloca cada aparato")).toBeVisible();
  expect(await list()).toEqual([]);
});

test("si falla el servidor, el alta de un sensor no se pierde", async ({ page, isMobile }, info) => {
  await saveFromCadastre(page, REF, `Sensor sin red ${info.project.name}`);
  const url = /\/sensors$/;
  await page.route(url, (r) => r.fulfill({ status: 502, json: { detail: "Sin sensores" } }));
  await button(page, "Ver en 3D").click();
  await in3d(page);
  await button(page, "Sensores").click();
  await expect(page.getByRole("alert")).toHaveText("Sin sensores");
  await page.unroute(url);
  await button(page, "Reintentar").click();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await button(page, "Hecho").click();
  await button(page, "Volver al mapa").click();

  const { tap, x, y } = await startNew(page, isMobile);
  await page.route(url, (r) => (r.request().method() === "POST" ? r.abort() : r.fallback()));
  await tap(x, y);
  await page.getByLabel("Nombre").fill("Pozo");
  await button(page, "Guardar").click();
  await expect(page.getByRole("alert")).toContainText("No hay conexión");
  await page.unroute(url);
  await button(page, "Guardar").click();
  await expect(page.getByRole("heading", { name: "Clave de «Pozo»" })).toBeVisible();
});
