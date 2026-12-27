import proj4 from "proj4";

export type LonLat = [lon: number, lat: number];
export type SceneXZ = [x: number, z: number];

/**
 * Marco local de una parcela, en metros: este = +x, norte = -z, altura = +y.
 * Es la misma proyección que `backend/src/terral/geo/frame.py`; `contracts/frame-cases.json` lo comprueba.
 */
export function localFrame([lon0, lat0]: LonLat) {
  const p = proj4(
    "+proj=longlat +ellps=GRS80 +no_defs",
    `+proj=tmerc +lat_0=${lat0} +lon_0=${lon0} +k=1 +x_0=0 +y_0=0 +ellps=GRS80 +units=m +no_defs`,
  );
  return {
    toScene(lonLat: LonLat): SceneXZ {
      const [east, north] = p.forward(lonLat);
      return [east, -north];
    },
    toLonLat([x, z]: SceneXZ): LonLat {
      return p.inverse([x, -z]);
    },
  };
}
