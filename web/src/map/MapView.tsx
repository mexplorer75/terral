import { Map as MapLibre, ScaleControl, setWorkerUrl } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { useEffect, useRef } from "react";
import type { LonLat } from "../geo/frame";
import { mapStyle } from "./style";

// Vite mueve la librería y MapLibre deja de encontrar su worker; sin él no hay GeoJSON ni teselas vectoriales.
setWorkerUrl(workerUrl);

const COSTA_TROPICAL: LonLat = [-3.53, 36.7585];

/** Avisa con el mapa cuando ya admite cambios de capas, y con `null` al desmontarse. */
export function MapView({ onReady, inert }: { onReady: (map: MapLibre | null) => void; inert: boolean }) {
  const box = useRef<HTMLDivElement>(null);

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
    m.once("style.load", () => onReady(m));
    return () => {
      onReady(null);
      m.remove();
    };
  }, [onReady]);

  return <div ref={box} className="map" inert={inert} />;
}
