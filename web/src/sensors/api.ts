import { request, send } from "../api";

export interface Sensor {
  id: number;
  name: string;
  kind: string;
  label: string;
  unit: string;
  /** Metros de escena. */
  x: number;
  z: number;
  /** `null` si el aparato no ha enviado nada. Nunca se rellena con un valor inventado. */
  last: { at: string; value: number } | null;
}

export interface Kind {
  kind: string;
  label: string;
  unit: string;
}

/** La clave solo se puede ver al crearla. */
export interface SensorWithKey {
  sensor: Sensor;
  key: string;
}

const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

export const getKinds = (signal: AbortSignal) => request<Kind[]>("/api/sensor-kinds", { signal });
export const getSensors = (parcelId: number, signal: AbortSignal) =>
  request<Sensor[]>(`/api/parcels/${parcelId}/sensors`, { signal });
export const createSensor = (parcelId: number, s: Pick<Sensor, "name" | "kind" | "x" | "z">) =>
  request<SensorWithKey>(`/api/parcels/${parcelId}/sensors`, json("POST", s));
export const updateSensor = (id: number, s: Pick<Sensor, "name" | "x" | "z">) =>
  request<Sensor>(`/api/sensors/${id}`, json("PUT", s));
export const deleteSensor = (id: number) => send(`/api/sensors/${id}`, { method: "DELETE" });
export const renewKey = (id: number) => request<SensorWithKey>(`/api/sensors/${id}/key`, { method: "POST" });
