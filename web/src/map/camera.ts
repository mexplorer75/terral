import type { LngLatBoundsLike, Map as MapLibre } from "maplibre-gl";

/** Encuadra una caja en la parte del mapa que no tapan los paneles. */
export function flyToBox(map: MapLibre, box: LngLatBoundsLike) {
  const wide = map.getContainer().clientWidth > 700;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  map.fitBounds(box, {
    padding: wide
      ? { left: 380, top: 90, right: 60, bottom: 60 }
      : { left: 30, top: 140, right: 30, bottom: map.getContainer().clientHeight * 0.52 },
    maxZoom: 19,
    duration: reduced ? 0 : 900,
  });
}
