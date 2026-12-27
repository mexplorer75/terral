import { expect, test } from "vitest";
import { parcelName } from "./api";

test("nombre propuesto para una parcela del Catastro", () => {
  const rustic = { label: "Polígono 18 Parcela 47 MINASIERRA. MOTRIL (GRANADA)", cadastre: "18142A01800047" };
  const urban = { label: "LG SUS MOT-12 (POL-2) 80 MOTRIL (GRANADA)", cadastre: "3284804VF5638C" };
  expect(parcelName(rustic)).toBe("Polígono 18 Parcela 47");
  expect(parcelName(urban)).toBe("Parcela 3284804VF5638C");
});
