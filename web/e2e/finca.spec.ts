import type { Page } from "@playwright/test";
import type { Item } from "../src/farm/api";
import { button, canvas3d, expect, in3d, saveFromCadastre, test } from "./ayuda";

const REF = "18142A01800047";

async function openFarm(page: Page, isMobile: boolean) {
  const [id] = page.url().match(/\d+(?=&|$)/) ?? [];
  await button(page, "Ver en 3D").click();
  await in3d(page);
  await button(page, "Finca").click();
  const { width = 0, height = 0 } = (await canvas3d(page).boundingBox()) ?? {};
  // Centro de la parcela, donde el panel no llega ni en el móvil.
  const [x, y] = [width / 2, height * 0.52];
  return {
    tap: (dx: number, dy: number) =>
      isMobile ? page.touchscreen.tap(x + dx, y + dy) : page.mouse.click(x + dx, y + dy),
    items: async (): Promise<Item[]> =>
      (await (await page.request.get(`/api/parcels/${id}/farm`)).json()).items,
  };
}

test("dibujar camino, balsa, caseta y valla, cambiarlos y recargar", async ({ page, isMobile }, info) => {
  test.setTimeout(100_000);
  await saveFromCadastre(page, REF, `Finca ${info.project.name}`);
  const { tap, items } = await openFarm(page, isMobile);
  const saved = async (kinds: string) =>
    expect.poll(async () => (await items()).map((i) => i.kind).join()).toBe(kinds);

  await button(page, "Camino").click();
  await expect(button(page, "Terminar")).toBeDisabled();
  await tap(-110, 0);
  await tap(-60, 20);
  await tap(-20, -45);
  await button(page, "Quitar punto").click();
  await tap(100, 25);
  await button(page, "Terminar").click();
  await button(page, "Grava").click();
  await saved("camino");
  await expect.poll(async () => (await items())[0]).toMatchObject({ surface: "grava" });
  expect((await items())[0]).toHaveProperty("points.length", 3);
  await button(page, "Listo").click();

  // La balsa se acaba tocando el primer punto. Un borde cruzado no se puede terminar.
  await button(page, "Balsa").click();
  await tap(20, -45);
  await tap(70, -15);
  await tap(70, -45);
  await tap(20, -15);
  await expect(page.getByText("El borde se cruza")).toBeVisible();
  await expect(button(page, "Terminar")).toBeDisabled();
  for (let i = 0; i < 3; i++) await button(page, "Quitar punto").click();
  await tap(70, -45);
  await tap(70, -15);
  await tap(20, -15);
  await tap(20, -45);
  await saved("camino,balsa");
  await button(page, "Listo").click();

  await button(page, "Caseta").click();
  await tap(-50, -30);
  await page.getByLabel("Largo").fill("9");
  await button(page, "Chapa").click();
  await expect
    .poll(async () => (await items())[2])
    .toMatchObject({ kind: "caseta", length_m: 9, roof: "chapa" });
  const hut = (await items())[2] as Item & { kind: "caseta" };
  // Se arrastra su punto; en el móvil el panel no lo tapa.
  const grip = await page.locator(".grip").boundingBox();
  const from = [(grip?.x ?? 0) + 20, (grip?.y ?? 0) + 20] as const;
  if (isMobile) {
    expect((await page.locator(".farm").boundingBox())?.y).toBeGreaterThan(from[1] + 20);
    const touch = await page.context().newCDPSession(page);
    const send = (type: "touchStart" | "touchMove" | "touchEnd", k: number) =>
      touch.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: type === "touchEnd" ? [] : [{ x: from[0] - k * 5, y: from[1] }],
      });
    await send("touchStart", 0);
    for (let k = 1; k <= 6; k++) await send("touchMove", k);
    await send("touchEnd", 6);
  } else {
    await page.mouse.move(...from);
    await page.mouse.down();
    await page.mouse.move(from[0] - 30, from[1], { steps: 5 });
    await page.mouse.up();
  }
  await expect.poll(async () => ((await items())[2] as typeof hut).x).toBeLessThan(hut.x - 2);
  await page.screenshot({ path: `e2e/capturas/${info.project.name}-finca-caseta.png` });
  await button(page, "Deshacer").click(); // el arrastre entero es un paso
  await expect.poll(async () => ((await items())[2] as typeof hut).x).toBe(hut.x);
  await button(page, "Listo").click();

  await button(page, "Valla").click();
  await button(page, "Seguir toda la linde").click();
  await saved("camino,balsa,caseta,valla");
  expect((await items())[3]).toMatchObject({ closed: true, height_m: 2 });
  await button(page, "Listo").click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: `e2e/capturas/${info.project.name}-finca.png` });

  await page.reload();
  await in3d(page);
  await button(page, "Finca (4)").click();
  // Se elige tocándola en la escena.
  await page.waitForTimeout(500);
  await tap(45, -30);
  await button(page, "Quitar balsa").click();
  await saved("camino,caseta,valla");
});

test("si la finca no carga o no se guarda, se dice y no se pierde", async ({ page, isMobile }, info) => {
  await saveFromCadastre(page, REF, `Finca sin red ${info.project.name}`);
  const url = /\/farm$/;
  await page.route(url, (r) => r.fulfill({ status: 502, json: { detail: "Sin finca" } }));
  await button(page, "Ver en 3D").click();
  await in3d(page);
  await expect(page.getByRole("alert")).toContainText("Sin finca");
  await expect(button(page, "Finca")).toHaveCount(0); // sin lo guardado no se puede dibujar encima
  await page.unroute(url);
  await button(page, "Cargar la finca otra vez").click();
  await expect(button(page, "Finca")).toBeVisible();
  await button(page, "Volver al mapa").click();

  const { tap, items } = await openFarm(page, isMobile);
  await page.route(url, (r) => r.abort());
  await button(page, "Caseta").click();
  await tap(0, 0);
  await expect(page.getByRole("alert")).toContainText("No se han guardado los cambios");
  await page.unroute(url);
  await button(page, "Guardar otra vez").click();
  await expect(page.getByText("Cambios guardados.")).toBeVisible();
  expect(await items()).toHaveLength(1);
});

test("dibujar la línea de un bancal, cambiar su alto y caminar por él", async ({ page, isMobile }, info) => {
  test.setTimeout(100_000);
  await saveFromCadastre(page, REF, `Escalones ${info.project.name}`);
  const { tap, items } = await openFarm(page, isMobile);
  await button(page, "Bancal").click();
  await tap(-90, 0);
  await expect(button(page, "Terminar")).toBeDisabled();
  await tap(90, 0);
  await button(page, "Terminar").click();
  await expect(button(page, "Muro")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Auto", { exact: true })).toBeVisible();
  await expect
    .poll(async () => (await items())[0])
    .toMatchObject({ kind: "bancal", edge: "muro", height_m: null });
  await page.getByLabel("Alto").fill("3");
  await expect.poll(async () => (await items())[0]).toMatchObject({ height_m: 3 });
  await page.getByLabel("Alto").fill("0");
  await expect.poll(async () => (await items())[0]).toMatchObject({ height_m: null });
  await button(page, "Talud").click();
  await expect.poll(async () => (await items())[0]).toMatchObject({ edge: "talud" });
  await page.waitForTimeout(600);
  await page.screenshot({ path: `e2e/capturas/${info.project.name}-bancal.png` });

  // Se suelta y se vuelve a elegir tocando la línea.
  await button(page, "Listo").click();
  await tap(0, 0);
  await button(page, "Quitar bancal").click();
  await expect.poll(async () => (await items()).length).toBe(0);
  await button(page, "Deshacer").click();
  await expect.poll(async () => (await items()).length).toBe(1);

  await page.reload();
  await in3d(page);
  await expect(button(page, "Finca (1)")).toBeVisible();
  await button(page, "Caminar").click();
  await expect(button(page, "Ver con sus ojos")).toBeVisible();

  // Mientras se lee la guía, las teclas no mueven ni sacan del paseo.
  await button(page, "Cómo funciona").click();
  const guide = page.getByRole("dialog", { name: "Cómo funciona" });
  await guide.getByText("Finca: bancales").click();
  await expect(guide.getByText("En la línea sale el muro")).toBeVisible();
  await page.screenshot({ path: `e2e/capturas/${info.project.name}-guia.png` });
  await page.keyboard.press("Escape");
  await expect(guide).toBeHidden();
  await expect(button(page, "Ver con sus ojos")).toBeVisible();
});
