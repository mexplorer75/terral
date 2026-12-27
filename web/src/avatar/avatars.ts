import { MathUtils, type Object3D } from "three";
import { bird } from "./bird";
import { type Flight, fly } from "./flight";
import { strike } from "./gait";
import type { Place } from "./obstacles";
import { person } from "./person";
import { move, type Orders } from "./walk";

export type Who = "persona" | "pajaro";

/** Lo que tiene de propio cada personaje. El resto (cámara, teclas, palanca) es común. */
export interface Avatar {
  object: Object3D;
  /** Alturas sobre su posición: la que mira la cámara de detrás y la de sus ojos. */
  head: number;
  eyes: number;
  /** Distancia de la cámara: de salida, la menor y la mayor. */
  far: [start: number, least: number, most: number];
  /** De salida, cuánto mira la cámara hacia abajo: desde detrás y con sus ojos. */
  tilt: [behind: number, own: number];
  /** Plano cercano, para no cortar lo que tiene delante. */
  near: number;
  /** Lo que tarda la cámara en ponerse detrás al girar. */
  follow: number;
  move: (w: Flight, o: Orders, view: number, dt: number, place: Place, calm: boolean) => boolean;
  /** Coloca el cuerpo en su postura. */
  pose: (w: Flight, place: Place) => void;
  dispose: () => void;
}

export const AVATARS: Record<Who, { label: string; make: () => Avatar }> = {
  persona: {
    label: "Persona",
    make() {
      const f = person();
      return {
        object: f.object,
        head: 1.5,
        eyes: 1.62,
        far: [4, 2, 9],
        tilt: [0.2, 0.06],
        near: 0.12,
        follow: 0.7,
        move,
        pose(w, place) {
          const [sin, cos] = [Math.sin(w.heading), Math.cos(w.heading)];
          strike(f, w.phase, w.pace, (ahead, side) => {
            const y = place.floor(w.x + side * cos + ahead * sin, w.z - side * sin + ahead * cos);
            // Junto a un muro el otro pie no baja hasta abajo.
            return Number.isNaN(y) ? 0 : MathUtils.clamp(y - w.y, -0.5, 0.5);
          });
        },
        dispose: f.dispose,
      };
    },
  },
  pajaro: {
    label: "Pájaro",
    make() {
      const b = bird();
      return {
        object: b.object,
        head: 0.12,
        eyes: 0.03,
        far: [1.9, 1, 7],
        tilt: [0.6, 0.6],
        near: 0.2,
        follow: 1.1,
        move: fly,
        pose: (w) =>
          b.pose({
            phase: w.phase,
            beat: w.beat,
            hover: w.hover,
            bank: w.bank,
            climb: MathUtils.clamp(w.rise / 8, -1, 1),
          }),
        dispose: b.dispose,
      };
    },
  },
};
