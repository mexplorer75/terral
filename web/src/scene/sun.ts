import { Vector3 } from "three";

// Media mañana, desde el sureste: las sombras caen más o menos hacia donde caen en las fotos del IGN.
const AZIMUTH = (150 * Math.PI) / 180;
const ELEVATION = (48 * Math.PI) / 180;

/** Dirección hacia el sol: x al este, y arriba, z al sur. */
export const SUN = new Vector3(
  Math.sin(AZIMUTH) * Math.cos(ELEVATION),
  Math.sin(ELEVATION),
  -Math.cos(AZIMUTH) * Math.cos(ELEVATION),
);
