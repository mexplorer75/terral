import type { FeatureCollection } from "geojson";
import type { StyleSpecification } from "maplibre-gl";

export type BaseLayer = "foto" | "mapa";

const AZULETE = "#2438d6";
export const EMPTY: FeatureCollection = { type: "FeatureCollection", features: [] };

const wmts = (service: string, layer: string) =>
  `https://www.ign.es/wmts/${service}?service=WMTS&request=GetTile&version=1.0.0&layer=${layer}` +
  "&style=default&tilematrixset=GoogleMapsCompatible&tilematrix={z}&tilerow={y}&tilecol={x}&format=image/jpeg";

const round = { "line-cap": "round", "line-join": "round" } as const;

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
    parcelas: { type: "geojson", data: EMPTY },
    borrador: { type: "geojson", data: EMPTY },
    guia: { type: "geojson", data: EMPTY },
  },
  layers: [
    { id: "foto", type: "raster", source: "foto" },
    { id: "mapa", type: "raster", source: "mapa", layout: { visibility: "none" } },
    {
      id: "parcelas-relleno",
      type: "fill",
      source: "parcelas",
      paint: { "fill-color": AZULETE, "fill-opacity": ["case", ["get", "selected"], 0.26, 0.12] },
    },
    {
      id: "parcelas-halo",
      type: "line",
      source: "parcelas",
      layout: round,
      paint: { "line-color": "#fff", "line-width": ["case", ["get", "selected"], 6, 4] },
    },
    {
      id: "parcelas-borde",
      type: "line",
      source: "parcelas",
      layout: round,
      paint: { "line-color": AZULETE, "line-width": ["case", ["get", "selected"], 3, 1.75] },
    },
    {
      id: "borrador-relleno",
      type: "fill",
      source: "borrador",
      filter: ["==", ["geometry-type"], "Polygon"],
      paint: { "fill-color": AZULETE, "fill-opacity": 0.2 },
    },
    {
      id: "borrador-halo",
      type: "line",
      source: "borrador",
      layout: round,
      paint: { "line-color": "#fff", "line-width": 6 },
    },
    {
      id: "borrador-borde",
      type: "line",
      source: "borrador",
      layout: round,
      paint: { "line-color": AZULETE, "line-width": 3 },
    },
    {
      id: "guia",
      type: "line",
      source: "guia",
      layout: round,
      paint: { "line-color": "#fff", "line-width": 2.5, "line-dasharray": [1, 2] },
    },
  ],
};
