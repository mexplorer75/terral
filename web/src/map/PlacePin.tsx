import { type Map as MapLibre, Marker } from "maplibre-gl";
import { useEffect } from "react";
import type { Position } from "../places/api";
import { flyToBox } from "./camera";

const HALF_SIDE = 0.0018; // unos 200 m alrededor de un punto sin extensión propia

/** Lleva el mapa al lugar encontrado y lo señala. No recibe clics: debajo se tiene que poder dibujar. */
export function PlacePin({ map, place }: { map: MapLibre; place: Position }) {
  useEffect(() => {
    const { lon, lat, bbox } = place;
    flyToBox(map, bbox ?? [lon - HALF_SIDE, lat - HALF_SIDE, lon + HALF_SIDE, lat + HALF_SIDE]);
    const element = document.createElement("div");
    element.className = "pin";
    const marker = new Marker({ element, anchor: "bottom-left" }).setLngLat([lon, lat]).addTo(map);
    return () => {
      marker.remove();
    };
  }, [map, place]);
  return null;
}
