import type { GeoJSONSource, MapLayerMouseEvent, Map as MapLibre } from "maplibre-gl";
import { useEffect } from "react";
import type { Parcel } from "../parcels/api";

interface Props {
  map: MapLibre;
  parcels: Parcel[];
  selectedId: number | null;
  /** `null` mientras se dibuja: los clics son del contorno. */
  onSelect: ((id: number) => void) | null;
}

export function ParcelLayer({ map, parcels, selectedId, onSelect }: Props) {
  useEffect(() => {
    map.getSource<GeoJSONSource>("parcelas")?.setData({
      type: "FeatureCollection",
      features: parcels.map((p) => ({
        type: "Feature",
        properties: { id: p.id, selected: p.id === selectedId },
        geometry: p.boundary,
      })),
    });
  }, [map, parcels, selectedId]);

  useEffect(() => {
    if (!onSelect) return;
    const click = (e: MapLayerMouseEvent) => onSelect(e.features?.[0]?.properties.id);
    const cursor = (value: string) => () => {
      map.getCanvas().style.cursor = value;
    };
    const enter = cursor("pointer");
    const leave = cursor("");
    map.on("click", "parcelas-relleno", click);
    map.on("mouseenter", "parcelas-relleno", enter);
    map.on("mouseleave", "parcelas-relleno", leave);
    return () => {
      leave();
      map.off("click", "parcelas-relleno", click);
      map.off("mouseenter", "parcelas-relleno", enter);
      map.off("mouseleave", "parcelas-relleno", leave);
    };
  }, [map, onSelect]);

  return null;
}
