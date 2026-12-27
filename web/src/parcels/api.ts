import { request } from "../api";
import type { LonLat } from "../geo/frame";

export interface Parcel {
  id: number;
  name: string;
  boundary: { type: "Polygon"; coordinates: [LonLat[]] };
  origin: LonLat;
  area_m2: number;
  perimeter_m: number;
  length_m: number;
  width_m: number;
}

type Changes = Partial<Pick<Parcel, "name" | "boundary">>;

const call = <T>(path: string, method = "GET", body?: unknown) =>
  request<T>(`/api/parcels${path}`, {
    method,
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : null,
  });

export const listParcels = () => call<Parcel[]>("");
export const createParcel = (p: Required<Changes>) => call<Parcel>("", "POST", p);
export const updateParcel = (id: number, p: Changes) => call<Parcel>(`/${id}`, "PATCH", p);
export const deleteParcel = (id: number) => call<void>(`/${id}`, "DELETE");
