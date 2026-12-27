import type { Edit } from "../src/trees/api";
import {
  button,
  canvas3d,
  expect,
  heading,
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
  // Hasta que gire, no un tiempo fijo: con el equipo ocupado hay pocos fotogramas.
  await page.keyboard.down("KeyE");
  await expect.poll(async () => Math.abs((await heading(page)) - before)).toBeGreaterThan(0.1);
  await page.keyboard.up("KeyE");
  const turned = await steady(page);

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

test("corregir los árboles: zona, deshacer, añadir, mover, medidas y recargar", async ({
  page,
  isMobile,
}, info) => {
  await saveFromCadastre(page, "18142A01800047", `Corregida ${info.project.name}`);
  const [id] = page.url().match(/\d+(?=&|$)/) ?? [];
  const edits = async (): Promise<Edit[]> =>
    (await (await page.request.get(`/api/parcels/${id}/trees`)).json()).edits;
  await button(page, "Ver en 3D").click();
  await in3d(page);
  await expect(treesBox(page)).toBeChecked();
  const total = async () => Number.parseInt(await page.locator(".trees label").innerText(), 10);
  const before = await total();
  await button(page, "Corregir árboles").click();
  const box = (await canvas3d(page).boundingBox()) ?? { width: 0, height: 0 };
  // Centro de la parcela en pantalla. En el móvil el panel tapa la parte de arriba.
  const [x, y] = [box.width / 2, box.height * (isMobile ? 0.52 : 0.5)];

  const touch = isMobile ? await page.context().newCDPSession(page) : null;
  const drag = async (from: [number, number], to: [number, number]) => {
    const steps = Array.from({ length: 7 }, (_, i) => ({
      x: from[0] + ((to[0] - from[0]) * i) / 6,
      y: from[1] + ((to[1] - from[1]) * i) / 6,
    }));
    for (const [i, at] of steps.entries()) {
      const type = i ? "touchMove" : "touchStart";
      if (touch) await touch.send("Input.dispatchTouchEvent", { type, touchPoints: [at] });
      else {
        await page.mouse.move(at.x, at.y);
        if (!i) await page.mouse.down();
      }
    }
    if (touch) await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    else await page.mouse.up();
  };

  await button(page, "Zona").click();
  await drag([x - 60, y - 60], [x + 60, y + 60]);
  const many = page.getByRole("button", { name: /^Quitar \d+ árboles$/ });
  const n = Number.parseInt((await many.innerText()).slice(7), 10);
  await many.click();
  await expect.poll(async () => (await edits()).length).toBe(n);
  expect((await edits()).every((e) => e.tree === null)).toBe(true);
  await button(page, "Deshacer").click();
  await expect.poll(edits).toEqual([]);

  // Se busca un hueco entre los árboles, que están cada 12 m.
  await button(page, "Añadir").click();
  const remove = button(page, "Quitar árbol");
  const undo = button(page, "Deshacer");
  let spot: [number, number] | null = null;
  for (const [dx, dy] of [
    [0, 0],
    [9, 0],
    [0, 9],
    [9, 9],
    [-9, 5],
  ] as const) {
    if (isMobile) await page.touchscreen.tap(x + dx, y + dy);
    else await page.mouse.click(x + dx, y + dy);
    await expect(remove).toBeVisible(); // nuevo, o el que ya estaba ahí
    await page.waitForTimeout(300);
    if (await undo.isEnabled()) {
      spot = [x + dx, y + dy];
      break;
    }
  }
  if (!spot) throw new Error("No se ha podido añadir ningún árbol");
  await expect.poll(async () => (await edits()).length).toBe(1);
  const added = (await edits())[0]?.tree;
  // El panel crece al elegir un árbol: no puede taparlo.
  const panel = await page.locator(".tree-edit").boundingBox();
  if (isMobile) expect(panel?.y).toBeGreaterThan(spot[1] + 30);
  await page.screenshot({ path: `e2e/capturas/${info.project.name}-corregir.png` });

  await drag(spot, [spot[0] + 30, spot[1] + 15]);
  await expect.poll(async () => (await edits())[0]?.tree?.x).toBeGreaterThan((added?.x ?? 0) + 1);

  await page.getByLabel("Altura").fill("9");
  await page.getByLabel("Ancho").fill("6");
  await expect.poll(async () => (await edits())[0]?.tree).toMatchObject({ height_m: 9, radius_m: 3 });
  await button(page, "Hecho").click();
  expect(await total()).toBe(before + 1);

  await page.reload();
  await in3d(page);
  await expect(treesBox(page)).toBeChecked();
  expect(await total()).toBe(before + 1);
  await expect(page.getByText("1 corrección tuya")).toBeVisible();
  await button(page, "Corregir árboles").click();
  await button(page, "Volver a lo detectado").click();
  await expect.poll(edits).toEqual([]);
});
