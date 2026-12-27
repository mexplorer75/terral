import { Map as MapLibre, ScaleControl, setWorkerUrl } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { useEffect, useRef } from "react";
import type { LonLat } from "../geo/frame";
import { type BaseLayer, mapStyle } from "./style";

// Vite mueve la librería y MapLibre deja de encontrar su worker; sin él no hay GeoJSON ni teselas vectoriales.
setWorkerUrl(workerUrl);

const COSTA_TROPICAL: LonLat = [-3.53, 36.7585];

interface Props {
  base: BaseLayer;
  onPointer: (p: LonLat) => void;
}

export function MapView({ base, onPointer }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibre>(null);

  useEffect(() => {
    if (!box.current) return;
    const m = new MapLibre({
      container: box.current,
      style: mapStyle,
      center: COSTA_TROPICAL,
      zoom: 14.5,
      maxZoom: 20.5,
      attributionControl: { compact: false },
    });
    m.addControl(new ScaleControl({ unit: "metric" }), "bottom-right");
    m.on("mousemove", (e) => onPointer([e.lngLat.lng, e.lngLat.lat]));
    m.on("move", () => onPointer(m.getCenter().toArray() as LonLat));
    map.current = m;
    return () => {
      m.remove();
      map.current = null;
    };
  }, [onPointer]);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const apply = () => {
      for (const id of ["foto", "mapa"] as const) {
        m.setLayoutProperty(id, "visibility", id === base ? "visible" : "none");
      }
    };
    if (m.isStyleLoaded()) apply();
    else m.once("load", apply);
  }, [base]);

  return <div ref={box} className="map" />;
}
