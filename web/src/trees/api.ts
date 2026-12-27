import { request, send } from "../api";

/** Árbol en metros de escena, con la posición en el centro de la copa. */
export interface TreeSize {
  x: number;
  z: number;
  radius_m: number;
  height_m: number;
  /** Color medio de su copa en la foto. */
  color: string;
}

/** Árbol visto en la foto aérea. */
export interface Tree extends TreeSize {
  /** La altura viene del LiDAR del IGN; si no, está estimada por el ancho de la copa. */
  measured: boolean;
}

/** Corrección a mano. `origin` es dónde se detectó, o `null` si se añadió. Sin `tree`, está quitado. */
export interface Edit {
  id: string;
  origin: [x: number, z: number] | null;
  tree: TreeSize | null;
}

export const getTrees = (parcelId: number, signal: AbortSignal) =>
  request<{ trees: Tree[]; edits: Edit[] }>(`/api/parcels/${parcelId}/trees`, { signal });

/** Sustituye todas las correcciones de la parcela. */
export const saveEdits = (parcelId: number, edits: Edit[]) =>
  send(`/api/parcels/${parcelId}/trees/edits`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ edits }),
  });
