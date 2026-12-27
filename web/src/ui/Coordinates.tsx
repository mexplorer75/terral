import type { Map as MapLibre, MapMouseEvent } from "maplibre-gl";
import { useEffect, useState } from "react";
import type { LonLat } from "../geo/frame";

const degrees = (v: number, positive: string, negative: string) =>
  `${Math.abs(v).toLocaleString("es-ES", { minimumFractionDigits: 5, maximumFractionDigits: 5 })}° ${v >= 0 ? positive : negative}`;

export function Coordinates({ map }: { map: MapLibre }) {
  const [[lon, lat], setPoint] = useState<LonLat>(() => map.getCenter().toArray() as LonLat);
  useEffect(() => {
    const pointer = (e: MapMouseEvent) => setPoint([e.lngLat.lng, e.lngLat.lat]);
    const center = () => setPoint(map.getCenter().toArray() as LonLat);
    map.on("mousemove", pointer);
    map.on("moveend", center);
    return () => {
      map.off("mousemove", pointer);
      map.off("moveend", center);
    };
  }, [map]);
  return (
    <p className="coords">
      <span>{degrees(lat, "N", "S")}</span>
      <span>{degrees(lon, "E", "O")}</span>
    </p>
  );
}
