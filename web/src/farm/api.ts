import { request, send } from "../api";
import type { SceneXZ } from "../geo/frame";

// Los mismos tipos y límites que `backend/src/terral/farm/models.py`.
export interface Road {
  kind: "camino";
  id: string;
  points: SceneXZ[];
  width_m: number;
  surface: "tierra" | "grava" | "hormigon";
}
export interface Pond {
  kind: "balsa";
  id: string;
  points: SceneXZ[];
  /** Del borde, sobre el suelo más alto que toca. */
  height_m: number;
  edge: "lamina" | "hormigon";
}
export interface Hut {
  kind: "caseta";
  id: string;
  x: number;
  z: number;
  width_m: number;
  length_m: number;
  /** De las paredes. */
  height_m: number;
  angle_deg: number;
  roof: "teja" | "chapa" | "plana";
}
export interface Fence {
  kind: "valla";
  id: string;
  points: SceneXZ[];
  closed: boolean;
  height_m: number;
}
export interface Terrace {
  kind: "bancal";
  id: string;
  /** El borde del bancal: ahí va el muro, y el terreno queda llano a los dos lados. */
  points: SceneXZ[];
  edge: "muro" | "talud";
  /** Del muro. `null`: el que haga falta para que quede llano hasta la línea siguiente. */
  height_m: number | null;
}
export type Item = Road | Pond | Hut | Fence | Terrace;
export type Kind = Item["kind"];

export const getFarm = (parcelId: number, signal: AbortSignal) =>
  request<{ items: Item[] }>(`/api/parcels/${parcelId}/farm`, { signal });

/** Sustituye todos los elementos de la parcela. */
export const saveFarm = (parcelId: number, items: Item[]) =>
  send(`/api/parcels/${parcelId}/farm`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ items }),
  });
