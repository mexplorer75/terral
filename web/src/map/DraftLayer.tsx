import { type GeoJSONSource, type Map as MapLibre, type MapMouseEvent, Marker } from "maplibre-gl";
import { useEffect, useRef } from "react";
import type { LonLat } from "../geo/frame";
import {
  addPoint,
  canClose,
  insertPoint,
  midpoints,
  movePoint,
  nudge,
  removePoint,
  type Shape,
  toRing,
} from "../parcels/draft";
import { EMPTY } from "./style";

interface Props {
  map: MapLibre;
  shape: Shape;
  /** Mientras se arrastra: se ve, pero aún no entra en el historial. */
  onPreview: (s: Shape) => void;
  onCommit: (s: Shape) => void;
}

const ARROWS: Record<string, [east: number, north: number]> = {
  ArrowUp: [0, 1],
  ArrowDown: [0, -1],
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
};
const STEP_M = 0.5;
const BIG_STEP_M = 5;
const LONG_PRESS_MS = 550;

/** Contorno en edición. Las esquinas son botones: se arrastran, se tocan y se usan con el teclado. */
export function DraftLayer({ map, ...props }: Props) {
  const latest = useRef(props);
  latest.current = props;
  const corners = useRef<Marker[]>([]);
  const middles = useRef<Marker[]>([]);
  const { shape } = props;

  useEffect(() => {
    const guide = map.getSource<GeoJSONSource>("guia");
    const canvas = map.getCanvas();

    const click = (e: MapMouseEvent) => {
      const { shape: s, onCommit } = latest.current;
      if (s.closed) return;
      // El segundo clic de un doble clic cierra, no añade otra esquina encima.
      if (e.originalEvent.detail > 1) {
        if (canClose(s)) onCommit({ ...s, closed: true });
        return;
      }
      onCommit(addPoint(s, [e.lngLat.lng, e.lngLat.lat]));
    };
    const move = (e: MapMouseEvent) => {
      const { shape: s } = latest.current;
      const last = s.points.at(-1);
      canvas.style.cursor = s.closed ? "" : "crosshair";
      guide?.setData(
        last && !s.closed
          ? {
              type: "Feature",
              properties: {},
              geometry: { type: "LineString", coordinates: [last, [e.lngLat.lng, e.lngLat.lat]] },
            }
          : EMPTY,
      );
    };
    map.doubleClickZoom.disable();
    map.on("click", click);
    map.on("mousemove", move);
    return () => {
      map.off("click", click);
      map.off("mousemove", move);
      map.doubleClickZoom.enable();
      canvas.style.cursor = "";
      guide?.setData(EMPTY);
      map.getSource<GeoJSONSource>("borrador")?.setData(EMPTY);
      for (const m of [...corners.current, ...middles.current]) m.remove();
      corners.current = [];
      middles.current = [];
    };
  }, [map]);

  useEffect(() => {
    const { points, closed } = shape;
    if (closed) map.getSource<GeoJSONSource>("guia")?.setData(EMPTY);
    map.getSource<GeoJSONSource>("borrador")?.setData(
      points.length < 2
        ? EMPTY
        : {
            type: "Feature",
            properties: {},
            geometry: closed
              ? { type: "Polygon", coordinates: [toRing(points)] }
              : { type: "LineString", coordinates: points },
          },
    );

    const corner = (i: number) => {
      let base: Shape | null = null; // el contorno al empezar a arrastrar
      const { marker, button } = handle("corner", {
        drag: (p) => {
          base ??= latest.current.shape;
          latest.current.onPreview(movePoint(base, i, p));
        },
        drop: (p) => {
          if (base) latest.current.onCommit(movePoint(base, i, p));
          base = null;
        },
      });
      button.addEventListener("click", (e) => {
        e.stopPropagation();
        if (held()) return;
        const { shape: s, onCommit } = latest.current;
        // Al hacer doble clic en el mapa, el segundo cae sobre la esquina recién puesta.
        const doubled = e.detail > 1 && i === s.points.length - 1;
        if ((i === 0 || doubled) && canClose(s)) onCommit({ ...s, closed: true });
      });
      const remove = () => latest.current.onCommit(removePoint(latest.current.shape, i));
      const held = onLongPress(button, remove);
      button.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        e.stopPropagation();
        // Con el dedo ya lo atiende la pulsación larga; en iPhone este evento ni siquiera llega.
        if ((e as PointerEvent).pointerType !== "touch") remove();
      });
      button.addEventListener("keydown", (e) => {
        const { shape: s, onCommit } = latest.current;
        const arrow = ARROWS[e.key];
        const p = s.points[i];
        if (arrow && p) {
          const step = e.shiftKey ? BIG_STEP_M : STEP_M;
          onCommit(movePoint(s, i, nudge(p, arrow[0] * step, arrow[1] * step)));
        } else if (e.key === "Delete" || e.key === "Backspace") {
          onCommit(removePoint(s, i));
        } else return;
        e.preventDefault();
        e.stopPropagation();
      });
      return marker;
    };

    const middle = (i: number) => {
      let base: Shape | null = null;
      const { marker, button } = handle("middle", {
        drag: (p) => {
          base ??= latest.current.shape;
          latest.current.onPreview(insertPoint(base, i, p));
        },
        drop: (p) => {
          if (base) latest.current.onCommit(insertPoint(base, i, p));
          base = null;
        },
      });
      button.setAttribute("aria-label", `Añadir una esquina después de la ${i + 1}`);
      button.addEventListener("click", (e) => {
        e.stopPropagation();
        const s = latest.current.shape;
        const p = midpoints(s)[i];
        if (p) latest.current.onCommit(insertPoint(s, i, p));
      });
      return marker;
    };

    sync(map, corners.current, points, corner);
    corners.current.forEach((m, i) => {
      const first = i === 0 && canClose(shape);
      m.getElement().classList.toggle("closes", first);
      m.getElement().setAttribute("aria-label", first ? "Esquina 1: cerrar el contorno" : `Esquina ${i + 1}`);
    });
    // Arrastrar un punto medio ya añade una esquina a la vista previa; si se recolocaran, se perdería el que
    // se lleva en la mano.
    if (!middles.current.some((m) => m.getElement().classList.contains("dragging"))) {
      sync(map, middles.current, midpoints(shape), middle);
    }
  }, [map, shape]);

  return null;
}

/** Reutiliza los marcadores que ya hay: recrearlos cortaría el arrastre y el foco del teclado. */
function sync(map: MapLibre, markers: Marker[], points: LonLat[], create: (i: number) => Marker) {
  for (const m of markers.splice(points.length)) m.remove();
  points.forEach((p, i) => {
    const m = markers[i];
    if (m) m.setLngLat(p);
    else markers.push(create(i).setLngLat(p).addTo(map));
  });
}

/** Avisa al mantener el dedo quieto. Lo que devuelve dice si el toque que acaba de terminar fue largo. */
function onLongPress(button: HTMLElement, action: () => void) {
  let timer = 0;
  let start = [0, 0];
  let long = false;
  const cancel = () => clearTimeout(timer);
  button.addEventListener("pointerdown", (e) => {
    long = false;
    if (e.pointerType !== "touch") return;
    start = [e.clientX, e.clientY];
    timer = window.setTimeout(() => {
      long = true;
      action();
    }, LONG_PRESS_MS);
  });
  button.addEventListener("pointermove", (e) => {
    if (Math.hypot(e.clientX - (start[0] ?? 0), e.clientY - (start[1] ?? 0)) > 8) cancel();
  });
  button.addEventListener("pointerup", cancel);
  button.addEventListener("pointercancel", cancel);
  return () => long;
}

function handle(kind: string, on: { drag: (p: LonLat) => void; drop: (p: LonLat) => void }) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = `handle ${kind}`;
  const marker = new Marker({ element: button, draggable: true });
  const at = () => marker.getLngLat().toArray() as LonLat;
  marker.on("dragstart", () => button.classList.add("dragging"));
  marker.on("drag", () => on.drag(at()));
  marker.on("dragend", () => {
    button.classList.remove("dragging");
    on.drop(at());
  });
  return { marker, button };
}
