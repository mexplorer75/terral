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

async function call<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  let r: Response;
  try {
    r = await fetch(`/api/parcels${path}`, {
      method,
      headers: body ? { "Content-Type": "application/json" } : {},
      body: body ? JSON.stringify(body) : null,
    });
  } catch {
    throw new Error("No hay conexión con el servidor. Vuelve a intentarlo.");
  }
  if (!r.ok) {
    const detail = await r.json().then(
      (j) => j.detail,
      () => null,
    );
    throw new Error(typeof detail === "string" ? detail : "El servidor no ha podido completar la operación.");
  }
  return (r.status === 204 ? undefined : await r.json()) as T;
}

export const listParcels = () => call<Parcel[]>("");
export const createParcel = (p: Required<Changes>) => call<Parcel>("", "POST", p);
export const updateParcel = (id: number, p: Changes) => call<Parcel>(`/${id}`, "PATCH", p);
export const deleteParcel = (id: number) => call<void>(`/${id}`, "DELETE");
