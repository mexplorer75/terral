import { expect, test } from "vitest";
import cases from "../../../contracts/frame-cases.json";
import { type LonLat, localFrame, type SceneXZ } from "./frame";

test.each(cases)("$name coincide con el servidor", ({ origin, lonlat, xz }) => {
  const f = localFrame(origin as LonLat);
  const [x, z] = f.toScene(lonlat as LonLat);
  expect(Math.hypot(x - (xz[0] as number), z - (xz[1] as number))).toBeLessThan(1e-3);
  const [lon, lat] = f.toLonLat(xz as SceneXZ);
  expect(lon).toBeCloseTo(lonlat[0] as number, 8);
  expect(lat).toBeCloseTo(lonlat[1] as number, 8);
});
