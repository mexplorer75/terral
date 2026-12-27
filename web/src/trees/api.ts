import { request } from "../api";

/** Árbol visto en la foto aérea. Posición en metros de escena, en el centro de la copa. */
export interface Tree {
  x: number;
  z: number;
  radius_m: number;
  height_m: number;
  /** La altura viene del LiDAR del IGN; si no, está estimada por el ancho de la copa. */
  measured: boolean;
  /** Color medio de su copa en la foto. */
  color: string;
}

export const getTrees = (parcelId: number, signal: AbortSignal) =>
  request<{ trees: Tree[] }>(`/api/parcels/${parcelId}/trees`, { signal }).then((r) => r.trees);
