import { useFrame, useThree } from "@react-three/fiber";
import { type RefObject, useEffect, useRef } from "react";
import { Vector3 } from "three";
import type { HeightField } from "./heightField";

export interface Pin {
  id: string;
  x: number;
  y: number;
  z: number;
}

interface Props {
  pins: Pin[];
  field: HeightField;
  /** Capa de HTML encima del lienzo: lo que lleve `data-post` se coloca sobre el punto con ese nombre. */
  layer: RefObject<HTMLDivElement | null>;
}

/** Pega etiquetas y tiradores de HTML a puntos de la escena. */
export function Pins({ pins, field, layer }: Props) {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => invalidate(), [pins, invalidate]);

  const v = useRef(new Vector3());
  useFrame(({ camera, size }) => {
    for (const tag of layer.current?.querySelectorAll<HTMLElement>("[data-post]") ?? []) {
      const p = pins.find((s) => s.id === tag.dataset.post);
      if (!p) {
        tag.style.visibility = "hidden";
        continue;
      }
      const top = v.current.set(p.x, p.y, p.z);
      const way = top.clone().sub(camera.position);
      const distance = way.length();
      const wall = field.hit({ from: camera.position, way: way.divideScalar(distance) }, 4);
      top.project(camera);
      tag.style.visibility = top.z < 1 ? "visible" : "hidden";
      tag.style.transform = `translate(${((top.x + 1) / 2) * size.width}px, ${((1 - top.y) / 2) * size.height}px)`;
      // Detrás de una loma se ve apagado, para que no parezca que está delante.
      tag.classList.toggle("is-behind", wall !== null && wall < distance - 2);
    }
  });
  return null;
}
