import { test as base, expect, type Locator, type Page } from "@playwright/test";

/** Fondo del mapa sin internet: una tesela gris para todo. */
export const TILE = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGOYNq8HAAOOAcETSL4FAAAAAElFTkSuQmCC",
  "base64",
);

/** Página que falla la prueba si hay un error de JavaScript sin atender. */
export const test = base.extend<{ page: Page }>({
  page: async ({ page }, use) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    // Un sombreador que no compila deja la escena sin pintar, pero no lanza nada.
    page.on("console", (m) => {
      if (m.text().includes("THREE.WebGLProgram")) errors.push(m.text());
    });
    if (!process.env.TERRAL_E2E_REAL) {
      await page.route("https://www.ign.es/**", (r) => r.fulfill({ body: TILE, contentType: "image/png" }));
    }
    await use(page);
    expect(errors).toEqual([]);
  },
});
export { expect };

export const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

export async function search(page: Page, text: string) {
  await page.getByRole("combobox", { name: "Buscar un lugar" }).fill(text);
  await page.getByRole("option").first().click();
}

/** Busca una referencia y guarda la parcela con el contorno del Catastro. */
export async function saveFromCadastre(page: Page, ref: string, name?: string) {
  await page.goto("/");
  await search(page, ref);
  await expect(page.getByRole("heading", { name: "Parcela nueva" })).toBeVisible();
  if (name) await page.getByLabel("Nombre").fill(name);
  await button(page, "Guardar").click();
  await expect(button(page, "Ver en 3D")).toBeVisible();
}

export const canvas3d = (page: Page) => page.locator(".scene canvas");

/** Espera a que la vista 3D esté abierta, con su foto y con la cámara ya parada. */
export async function in3d(page: Page) {
  await expect(page.locator(".scene.is-visible")).toBeAttached();
  await expect(page.locator(".scene .panel").getByRole("status")).toHaveCount(0);
  await steady(page);
}

/** Casilla «N árboles», que aparece cuando el servidor termina de buscarlos. */
export const treesBox = (page: Page) => page.getByRole("checkbox", { name: /árbol/ });

export const heading = (page: Page) =>
  page.locator(".compass svg").evaluate((e) => Number.parseFloat((e as SVGElement).style.transform.slice(7)));

/** Rumbo de la cámara en radianes, cuando deja de cambiar. */
export async function steady(page: Page) {
  let before = Number.NaN;
  await expect
    .poll(
      async () => {
        const now = await heading(page);
        const still = Math.abs(now - before) < 1e-4;
        before = now;
        return still;
      },
      { intervals: [700] },
    )
    .toBe(true);
  return before;
}

/** Sitio de algo que va con el mapa, cuando el mapa deja de volar. */
export async function settledBox(target: Locator) {
  let before = "";
  await expect
    .poll(
      async () => {
        const now = JSON.stringify(await target.boundingBox());
        const still = now === before;
        before = now;
        return still;
      },
      { intervals: [400] },
    )
    .toBe(true);
  return (await target.boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 };
}
