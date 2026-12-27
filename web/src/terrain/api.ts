import { request } from "../api";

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
