import { button, expect, in3d, saveFromCadastre, test, treesBox } from "./ayuda";

/** Con el IGN y el Catastro de verdad: `npm run e2e:real`. */
const PARCELS = [
  { kind: "llana", ref: "18178A00500032", where: "Santa Fe, Granada", slope: [0, 3] },
  { kind: "ladera", ref: "18142A01800047", where: "Motril, Granada", slope: [20, 40] },
  { kind: "canarias", ref: "38017A03000206", where: "Granadilla de Abona, Tenerife", slope: [30, 55] },
] as const;

for (const { kind, ref, where, slope } of PARCELS) {
  test(`${kind}: ${where}`, async ({ page }, info) => {
    await saveFromCadastre(page, ref);
    const fact = page.locator(".facts div", { hasText: "Pendiente media" }).locator("dd");
    await expect(fact).toBeVisible();
    const value = Number.parseInt(await fact.innerText(), 10);
    expect(value).toBeGreaterThanOrEqual(slope[0]);
    expect(value).toBeLessThanOrEqual(slope[1]);
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `e2e/capturas/${info.project.name}-${kind}-mapa.jpg`, quality: 80 });

    await button(page, "Ver en 3D").click();
    await in3d(page);
    await expect(page.locator(".scene").getByRole("alert")).toHaveCount(0);
    await expect(treesBox(page)).toBeChecked({ timeout: 30_000 });
    await page.waitForTimeout(1000);
    await page.screenshot({ path: `e2e/capturas/${info.project.name}-${kind}-3d.jpg`, quality: 80 });

    await page.reload();
    await in3d(page);
    await button(page, "Volver al mapa").click();
    await expect(fact).toBeVisible();
  });
}
