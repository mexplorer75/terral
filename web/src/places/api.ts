import { request } from "../api";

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
}

export const searchPlaces = (q: string, signal: AbortSignal) =>
  request<Place[]>(`/api/places?${new URLSearchParams({ q })}`, { signal });

export async function positionOf(place: Place, signal: AbortSignal): Promise<Position> {
  if (place.position) return place.position;
  const { id, type, label } = place;
  return request(`/api/places/locate?${new URLSearchParams({ id: id ?? "", type: type ?? "", label })}`, {
    signal,
  });
}
