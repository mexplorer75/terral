import { formatDecimal } from "../parcels/draft";
import type { Sensor } from "./api";

const HOUR = 3_600_000;
const FRESH_MS = HOUR; // una lectura más vieja se enseña como antigua

export type State = "sin" | "reciente" | "antigua";

export function stateOf({ last }: Sensor, now: number): State {
  if (!last) return "sin";
  return now - Date.parse(last.at) <= FRESH_MS ? "reciente" : "antigua";
}

export function readingOf({ last, unit }: Sensor): string {
  if (!last) return "Sin lecturas";
  return unit === "pH" ? `pH ${formatDecimal(last.value, 1)}` : `${formatDecimal(last.value, 1)} ${unit}`;
}

const ago = new Intl.RelativeTimeFormat("es", { numeric: "always" });

/** «hace 5 minutos». El reloj del aparato puede ir algo adelantado: eso cuenta como ahora mismo. */
export function agoOf(at: string, now: number): string {
  const minutes = Math.floor((now - Date.parse(at)) / 60_000);
  if (minutes < 1) return "ahora mismo";
  if (minutes < 60) return ago.format(-minutes, "minute");
  if (minutes < 48 * 60) return ago.format(-Math.floor(minutes / 60), "hour");
  return ago.format(-Math.floor(minutes / 1440), "day");
}

/** Orden para enviar una lectura. `VALOR` se deja sin rellenar: aquí no se inventan medidas. */
export const command = (origin: string, id: number, key: string) =>
  `curl -X POST ${origin}/api/sensors/${id}/readings \\
  -H "Authorization: Bearer ${key}" \\
  -H "Content-Type: application/json" \\
  -d '{"readings": [{"value": VALOR}]}'`;
