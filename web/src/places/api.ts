import { request } from "../api";
import type { Parcel } from "../parcels/api";

export interface Position {
  lon: number;
  lat: number;
  bbox: [west: number, south: number, east: number, north: number] | null;
}

export interface Place {
  label: string;
  detail: string;
  position: Position | null;
  id: string | null;
  type: string | null;
  /** Referencia catastral: se puede pedir su contorno. */
  cadastre: string | null;
}

export interface Outline {
  boundary: Parcel["boundary"];
  official_area_m2: number;
  /** La parcela tiene huecos o varios trozos y solo llega el borde del mayor. */
  partial: boolean;
}

export const cadastreOutline = (ref: string, signal: AbortSignal) =>
  request<Outline>(`/api/places/outline?${new URLSearchParams({ ref })}`, { signal });

/** «Polígono 18 Parcela 47» en las rústicas; en las demás, la referencia. */
export const parcelName = (place: Pick<Place, "label" | "cadastre">) =>
  /^Pol[ií]gono \d+ Parcela \d+/i.exec(place.label)?.[0] ?? `Parcela ${place.cadastre}`;

export const searchPlaces = (q: string, signal: AbortSignal) =>
  request<Place[]>(`/api/places?${new URLSearchParams({ q })}`, { signal });

export async function positionOf(place: Place, signal: AbortSignal): Promise<Position> {
  if (place.position) return place.position;
  const { id, type, label } = place;
  return request(`/api/places/locate?${new URLSearchParams({ id: id ?? "", type: type ?? "", label })}`, {
    signal,
  });
}
