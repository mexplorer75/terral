import type { LngLatBoundsLike, Map as MapLibre } from "maplibre-gl";

const MIN_VISIBLE = 80;

/** Encuadra una caja en la parte del mapa que no tapan los paneles. */
export function flyToBox(map: MapLibre, box: LngLatBoundsLike) {
  // En el siguiente fotograma, para medir el panel ya con su contenido nuevo.
  requestAnimationFrame(() => {
    const { clientWidth: width, clientHeight: height } = map.getContainer();
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let padding = { left: 380, top: 90, right: 60, bottom: 60 };
    if (width <= 700) {
      const panelTop = document.querySelector(".panel")?.getBoundingClientRect().top ?? height;
      const top = 140;
      // Si no cabe con estos márgenes, MapLibre no se mueve: siempre queda algo de hueco.
      const bottom = Math.max(0, Math.min(height - panelTop + 24, height - top - MIN_VISIBLE));
      padding = { left: 30, top, right: 30, bottom };
    }
    map.fitBounds(box, { padding, maxZoom: 19, duration: reduced ? 0 : 900 });
  });
}
