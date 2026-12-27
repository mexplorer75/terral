import type { LngLatBoundsLike, Map as MapLibre } from "maplibre-gl";

const MIN_VISIBLE = 80;
const MIN_FRAMED = 100;

/** Si la caja se ve entera y a un tamaño razonable. */
export function isFramed(map: MapLibre, [w, s, e, n]: [number, number, number, number]) {
  const { clientWidth, clientHeight } = map.getContainer();
  const corners = [map.project([w, n]), map.project([e, n]), map.project([e, s]), map.project([w, s])];
  const inside = corners.every((p) => p.x >= 0 && p.y >= 0 && p.x <= clientWidth && p.y <= clientHeight);
  const xs = corners.map((p) => p.x);
  const ys = corners.map((p) => p.y);
  const size = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  return inside && size >= MIN_FRAMED;
}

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
