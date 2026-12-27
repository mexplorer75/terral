import type { StyleSpecification } from "maplibre-gl";

export type BaseLayer = "foto" | "mapa";

const wmts = (service: string, layer: string) =>
  `https://www.ign.es/wmts/${service}?service=WMTS&request=GetTile&version=1.0.0&layer=${layer}` +
  "&style=default&tilematrixset=GoogleMapsCompatible&tilematrix={z}&tilerow={y}&tilecol={x}&format=image/jpeg";

export const mapStyle: StyleSpecification = {
  version: 8,
  sources: {
    foto: {
      type: "raster",
      tiles: [wmts("pnoa-ma", "OI.OrthoimageCoverage")],
      tileSize: 256,
      maxzoom: 19,
      attribution: "Ortofoto PNOA · CC BY 4.0 scne.es",
    },
    mapa: {
      type: "raster",
      tiles: [wmts("ign-base", "IGNBaseTodo")],
      tileSize: 256,
      maxzoom: 17,
      attribution: "Mapa base · CC BY 4.0 scne.es",
    },
  },
  layers: [
    { id: "foto", type: "raster", source: "foto" },
    { id: "mapa", type: "raster", source: "mapa", layout: { visibility: "none" } },
  ],
};
