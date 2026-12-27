import { request, send } from "../api";

/** Descripción del relieve. Las alturas van aparte, en binario: `/terrain/{key}`. */
export interface Terrain {
  x0: number;
  z0: number;
  step: number;
  cols: number;
  rows: number;
  key: string;
  missing: number;
  relief: { lowest_m: number; highest_m: number; slope_pct: number } | null;
  source_cell_m: number;
  attribution: string;
  /** Foto que cubre justo la rejilla, con el norte arriba: `/ortho/{key}`. */
  ortho: { key: string; width: number; height: number };
}

export const getTerrain = (parcelId: number, signal: AbortSignal) =>
  request<Terrain>(`/api/parcels/${parcelId}/terrain`, { signal });

/** Alturas en metros sobre el mar, fila a fila de norte a sur; `NaN` donde el IGN no tiene dato. */
export async function getHeights(parcelId: number, { key, cols, rows }: Terrain, signal: AbortSignal) {
  const r = await send(`/api/parcels/${parcelId}/terrain/${key}`, { signal });
  const heights = new Float32Array(await r.arrayBuffer());
  if (heights.length !== cols * rows)
    throw new Error("El relieve ha llegado incompleto. Vuelve a intentarlo.");
  return heights;
}

export const getPhoto = (parcelId: number, { ortho }: Terrain, signal: AbortSignal) =>
  send(`/api/parcels/${parcelId}/ortho/${ortho.key}`, { signal }).then((r) => r.blob());
