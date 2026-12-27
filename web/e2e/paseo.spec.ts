import type { Page } from "@playwright/test";
import { button, canvas3d, expect, heading, in3d, saveFromCadastre, steady, test } from "./ayuda";

const REF = "18142A01800047";

const place = async (page: Page) => {
  // Se escribe con el primer fotograma, que puede llegar después que los botones.
  await expect(canvas3d(page)).toHaveAttribute("data-walker", /\d,/);
  const at = await canvas3d(page).getAttribute("data-walker");
  return (at ?? "").split(",").map(Number) as [number, number, number];
};
const apart = (a: number[], b: number[]) => Math.hypot((a[0] ?? 0) - (b[0] ?? 0), (a[1] ?? 0) - (b[1] ?? 0));

/** Avanza hacia donde mira la cámara, con el teclado o con la palanca, hasta que se cumpla algo. */
async function forward(page: Page, isMobile: boolean, until: () => Promise<void>) {
  if (!isMobile) {
    await page.keyboard.down("KeyW");
    await until();
    return page.keyboard.up("KeyW");
  }
  const b = await page.locator(".stick").boundingBox();
  if (!b) throw new Error("no hay palanca");
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2 - 36);
  await until();
  await page.mouse.up();
}

test("caminar por la finca, chocar con una valla, mirar con sus ojos y salir", async ({
  page,
  isMobile,
}, info) => {
  test.setTimeout(100_000);
  await saveFromCadastre(page, REF, `Paseo ${info.project.name}`);
  const [id] = page.url().match(/\d+(?=&|$)/) ?? [];
  await button(page, "Ver en 3D").click();
  await in3d(page);
  const before = await heading(page);

  await button(page, "Caminar").click();
  await expect(button(page, "Ver con sus ojos")).toBeVisible();
  await expect(button(page, "Corregir árboles")).toBeHidden();
  const start = await place(page);
  await forward(page, isMobile, () =>
    expect.poll(async () => apart(await place(page), start)).toBeGreaterThan(2),
  );
  // Al soltar se para.
  let last = await place(page);
  await expect
    .poll(async () => {
      const now = await place(page);
      const moved = apart(now, last);
      last = now;
      return moved;
    })
    .toBe(0);
  await page.screenshot({ path: `e2e/capturas/${info.project.name}-paseo.png` });

  await button(page, "Ver con sus ojos").click();
  await expect(button(page, "Ver desde detrás")).toBeVisible();
  await button(page, "Dejar de caminar").click();
  await expect(button(page, "Caminar")).toBeVisible();
  expect(await steady(page)).toBeCloseTo(before, 2);

  // Una valla al norte de donde se empieza: no se pasa.
  const [x, z] = start;
  const wall = z - 3;
  const fence = {
    id: "v",
    kind: "valla",
    points: [
      [x - 60, wall],
      [x + 60, wall],
    ],
    closed: false,
    height_m: 2,
  };
  expect((await page.request.put(`/api/parcels/${id}/farm`, { data: { items: [fence] } })).ok()).toBe(true);
  await page.reload();
  await in3d(page);
  await expect(button(page, "Finca (1)")).toBeVisible();
  await button(page, "Caminar").click();
  await expect(button(page, "Ver con sus ojos")).toBeVisible();
  await forward(page, isMobile, async () => {
    await expect.poll(async () => (await place(page))[1]).toBeLessThan(wall + 0.6);
    await page.waitForTimeout(1500);
  });
  expect((await place(page))[1]).toBeGreaterThan(wall + 0.25);
});

test("con «reducir movimiento» se camina igual, y Esc sale", async ({ page, isMobile }, info) => {
  test.skip(isMobile, "sin teclado");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await saveFromCadastre(page, REF, `Paseo quieto ${info.project.name}`);
  await button(page, "Ver en 3D").click();
  await in3d(page);
  await button(page, "Caminar").click();
  await expect(button(page, "Ver con sus ojos")).toBeVisible();
  const from = await heading(page);
  await page.keyboard.down("KeyQ");
  await expect.poll(async () => Math.abs((await heading(page)) - from)).toBeGreaterThan(0.3);
  await page.keyboard.up("KeyQ");
  await page.keyboard.press("KeyV");
  await expect(button(page, "Ver desde detrás")).toBeVisible();
  await page.keyboard.press("Escape");
  await button(page, "Volver al mapa").click();
  await expect(button(page, "Ver en 3D")).toBeVisible();
});

test("volar, subir, bajar y cambiar a persona y de vuelta", async ({ page, isMobile }, info) => {
  test.setTimeout(100_000);
  await saveFromCadastre(page, REF, `Vuelo ${info.project.name}`);
  await button(page, "Ver en 3D").click();
  await in3d(page);
  const before = await heading(page);
  await button(page, "Volar").click();
  await expect(button(page, "Pájaro")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText(/^A \d+ m del suelo$/)).toBeVisible();
  const start = await place(page);
  expect(start[2]).toBeGreaterThan(20);
  await page.screenshot({ path: `e2e/capturas/${info.project.name}-vuelo.png` });

  /** Mantiene pulsado subir o bajar. */
  const lift = async (key: string, name: string, until: () => Promise<void>) => {
    if (!isMobile) {
      await page.keyboard.down(key);
      await until();
      return page.keyboard.up(key);
    }
    const b = await button(page, name).boundingBox();
    if (!b) throw new Error("no hay botón");
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await until();
    await page.mouse.up();
  };
  const height = () => place(page).then((p) => p[2]);
  await lift("Space", "Subir", () => expect.poll(height).toBeGreaterThan(start[2] + 3));
  await lift("KeyC", "Bajar", () => expect.poll(height).toBeLessThan(start[2] - 2));
  await forward(page, isMobile, () =>
    expect.poll(async () => apart(await place(page), start)).toBeGreaterThan(8),
  );

  await button(page, "Persona").click();
  await expect(button(page, "Dejar de caminar")).toBeVisible();
  await expect.poll(height).toBeLessThan(0.3);
  await button(page, "Pájaro").click();
  await expect.poll(height).toBeGreaterThan(20);
  await button(page, "Dejar de volar").click();
  await expect(button(page, "Volar")).toBeVisible();
  expect(await steady(page)).toBeCloseTo(before, 2);
});
