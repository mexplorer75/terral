import {
  button,
  canvas3d,
  expect,
  in3d,
  saveFromCadastre,
  search,
  settledBox,
  steady,
  test,
  treesBox,
} from "./ayuda";

test("buscar, dibujar, guardar, ver en 3D, volver y recargar", async ({ page, isMobile }, info) => {
  const name = `Bancal ${info.project.name}`;
  await page.goto("/");

  await search(page, "motril");
  await expect(page.locator(".pin")).toBeVisible();
  await settledBox(page.locator(".pin"));

  await button(page, "Dibujar parcela").click();
  const corners = isMobile
    ? [
        [90, 230],
        [320, 230],
        [320, 380],
        [90, 380],
      ]
    : [
        [500, 250],
        [900, 250],
        [900, 550],
        [500, 550],
      ];
  for (const [i, [x = 0, y = 0]] of corners.entries()) {
    if (isMobile) await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y);
    await expect(page.locator(".corner")).toHaveCount(i + 1);
    await page.waitForTimeout(350); // más seguido sería un doble clic
  }
  await button(page, "Cerrar contorno").click();
  await page.getByLabel("Nombre").fill(name);
  await button(page, "Guardar").click();

  await expect(page.getByRole("heading", { name })).toBeVisible();
  await expect(page.getByText("Pendiente media")).toBeVisible();
  const area = await page.locator(".facts dd").first().innerText();

  await button(page, "Ver en 3D").click();
  await in3d(page);
  // El terreno está dibujado: un lienzo vacío pesa muy poco.
  expect((await canvas3d(page).screenshot()).length).toBeGreaterThan(60_000);

  const before = await steady(page);
  await page.keyboard.press("KeyE", { delay: 500 });
  const turned = await steady(page);
  expect(Math.abs(turned - before)).toBeGreaterThan(0.1);

  await button(page, "Volver al mapa").click();
  await expect(page.locator(".scene.is-visible")).toHaveCount(0);
  await button(page, "Ver en 3D").click();
  await in3d(page);
  expect(await steady(page)).toBeCloseTo(turned, 3);

  await page.reload();
  await in3d(page);
  await button(page, "Volver al mapa").click();
  await expect(page.locator(".facts dd").first()).toHaveText(area);

  await button(page, "Borrar").click();
  await page.locator(".confirm").getByRole("button", { name: "Borrar" }).click();
  await expect(page.getByRole("heading", { name: "Parcelas" })).toBeVisible();
  await expect(page.getByText(name)).toHaveCount(0);
});

test("de la referencia catastral al 3D sin dibujar", async ({ page }, info) => {
  const name = `Catastro ${info.project.name}`;
  await saveFromCadastre(page, "18142A01800047", name);
  await button(page, "Ver en 3D").click();
  await in3d(page);
  await expect(page.getByRole("heading", { name })).toBeVisible();
});

test("con el dedo: girar en 3D y quitar una esquina", async ({ page, isMobile }) => {
  test.skip(!isMobile, "solo táctil");
  await saveFromCadastre(page, "18142A01800047", "Con el dedo");
  const touch = await page.context().newCDPSession(page);
  const send = (type: "touchStart" | "touchMove" | "touchEnd", x?: number, y?: number) =>
    touch.send("Input.dispatchTouchEvent", { type, touchPoints: x === undefined ? [] : [{ x, y: y ?? 0 }] });

  await button(page, "Editar").click();
  const corners = page.locator(".corner");
  const n = await corners.count();
  const box = await settledBox(corners.nth(1));
  await send("touchStart", box.x + 8, box.y + 8);
  await expect(corners).toHaveCount(n - 1);
  await send("touchEnd");
  await page.waitForTimeout(300);
  await expect(corners).toHaveCount(n - 1); // al levantar el dedo no pasa nada más
  await button(page, "Descartar").click();

  await button(page, "Ver en 3D").click();
  await in3d(page);
  const before = await steady(page);
  await send("touchStart", 120, 420);
  for (let x = 120; x <= 260; x += 20) await send("touchMove", x, 420);
  await send("touchEnd");
  expect(Math.abs((await steady(page)) - before)).toBeGreaterThan(0.2);
});

test("con «reducir movimiento» entra y sale sin animación", async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await saveFromCadastre(page, "18142A01800047", `Quieto ${info.project.name}`);
  await button(page, "Ver en 3D").click();
  await in3d(page);
  await button(page, "Volver al mapa").click();
  await expect(canvas3d(page)).toBeHidden({ timeout: 1000 });
  await button(page, "Ver en 3D").click();
  await in3d(page);
});

test("el panel no crece sobre la parcela cuando llega el relieve", async ({ page, isMobile }) => {
  test.skip(!isMobile, "en escritorio el panel va a un lado");
  let release = () => {};
  const held = new Promise<void>((r) => {
    release = r;
  });
  await page.route(/\/terrain$/, async (r) => {
    await held;
    await r.continue();
  });
  await saveFromCadastre(page, "18142A01800047", "Panel quieto");
  const panel = page.locator(".panel");
  await expect(page.getByText("Trayendo el relieve")).toBeVisible();
  const before = (await panel.boundingBox())?.y ?? 0;
  release();
  await expect(page.getByText("Pendiente media")).toBeVisible();
  const after = (await panel.boundingBox())?.y ?? 0;
  expect(Math.abs(after - before)).toBeLessThanOrEqual(4);
});

test("los árboles de la foto aparecen en 3D y se pueden quitar", async ({ page }, info) => {
  await saveFromCadastre(page, "18142A01800047", `Árboles ${info.project.name}`);
  await button(page, "Ver en 3D").click();
  await in3d(page);
  await expect(treesBox(page)).toBeChecked();
  // La foto de prueba tiene un árbol cada 12 m.
  const count = Number.parseInt(await page.locator(".trees label").innerText(), 10);
  expect(count).toBeGreaterThan(20);
  await page.waitForTimeout(500);
  const withTrees = await canvas3d(page).screenshot();
  await treesBox(page).uncheck();
  await page.waitForTimeout(500);
  expect((await canvas3d(page).screenshot()).equals(withTrees)).toBe(false);
  await treesBox(page).check();
  await page.waitForTimeout(500);
  await expect(treesBox(page)).toBeChecked();
});
