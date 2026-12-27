import { Map as MapLibre, ScaleControl, setWorkerUrl } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { useEffect, useRef, useState } from "react";
import type { LonLat } from "../geo/frame";
import { type BaseLayer, mapStyle } from "./style";

// Vite mueve la librería y MapLibre deja de encontrar su worker; sin él no hay GeoJSON ni teselas vectoriales.
setWorkerUrl(workerUrl);

const COSTA_TROPICAL: LonLat = [-3.53, 36.7585];

const BASES: BaseLayer[] = ["foto", "mapa"];
const TOO_MANY = 4; // teselas seguidas sin llegar para decir que el IGN no responde

/** Avisa con el mapa cuando ya admite cambios de capas, y con `null` al desmontarse. */
export function MapView({ onReady, inert }: { onReady: (map: MapLibre | null) => void; inert: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibre>(null);
  const [broken, setBroken] = useState(false); // el navegador no puede dibujarlo
  const [silent, setSilent] = useState(false); // no llegan las teselas

  useEffect(() => {
    if (!box.current) return;
    let m: MapLibre;
    try {
      m = new MapLibre({
        container: box.current,
        style: mapStyle,
        center: COSTA_TROPICAL,
        zoom: 14.5,
        maxZoom: 20.5,
        attributionControl: { compact: false },
      });
    } catch {
      setBroken(true);
      return;
    }
    map.current = m;
    let lost = 0;
    m.on("error", (e) => {
      const { sourceId, error } = e as typeof e & { sourceId?: string; error?: { status?: number } };
      // Fuera de España no hay teselas y eso no es una avería.
      if (!BASES.includes(sourceId as BaseLayer) || error?.status === 404) return;
      lost += 1;
      if (lost >= TOO_MANY) setSilent(true);
    });
    m.on("sourcedata", (e) => {
      if (!e.tile || !BASES.includes(e.sourceId as BaseLayer)) return;
      lost = 0;
      setSilent(false);
    });
    m.addControl(new ScaleControl({ unit: "metric" }), "bottom-right");
    m.once("style.load", () => onReady(m));
    return () => {
      onReady(null);
      map.current = null;
      m.remove();
    };
  }, [onReady]);

  const retry = () => {
    setSilent(false);
    for (const id of BASES) map.current?.refreshTiles(id);
  };

  return (
    <>
      <div ref={box} className="map" inert={inert} />
      {broken && (
        <p className="map-trouble" role="alert">
          Este navegador no puede dibujar el mapa. Prueba a activar la aceleración gráfica o usa otro
          navegador.
        </p>
      )}
      {silent && !inert && (
        <div className="map-trouble" role="alert">
          <span>El mapa del IGN no llega.</span>
          <button type="button" onClick={retry}>
            Reintentar
          </button>
        </div>
      )}
    </>
  );
}
