import { type PointerEvent, type RefObject, useRef } from "react";
import type { GroundAt } from "../scene/GroundTap";
import type { FarmState } from "./useFarm";

const SLOP = { mouse: 3, touch: 8 };
let drags = 0;

/** Tiradores sobre los puntos de lo que se dibuja o se cambia. `Pins` los pone en su sitio. */
export function Handles({ farm, groundAt }: { farm: FarmState; groundAt: RefObject<GroundAt | null> }) {
  const drag = useRef<{ x: number; y: number; dx: number; dy: number; name: string; moved: boolean }>(null);
  const { points, draft } = farm;
  const closes = draft && draft.kind !== "camino" && points.length >= 3;

  const down = (e: PointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const b = e.currentTarget.getBoundingClientRect();
    drag.current = {
      x: e.clientX,
      y: e.clientY,
      // Se arrastra el punto, no el sitio del tirador que se agarró.
      dx: b.x + b.width / 2 - e.clientX,
      dy: b.y + b.height / 2 - e.clientY,
      name: `punto-${drags++}`,
      moved: false,
    };
  };
  const move = (e: PointerEvent, i: number) => {
    const d = drag.current;
    if (!d) return;
    const slop = e.pointerType === "touch" ? SLOP.touch : SLOP.mouse;
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > slop) d.moved = true;
    const at = d.moved && groundAt.current?.(e.clientX + d.dx, e.clientY + d.dy);
    if (at) farm.move(i, at, d.name);
  };
  const up = (i: number) => {
    if (drag.current && !drag.current.moved) farm.tapPoint(i);
    drag.current = null;
  };

  return points.map((_, i) => (
    <div
      key={i}
      data-post={`punto-${i}`}
      className={`grip${closes && i === 0 ? " is-first" : ""}`}
      onPointerDown={down}
      onPointerMove={(e) => move(e, i)}
      onPointerUp={() => up(i)}
      onPointerCancel={() => {
        drag.current = null;
      }}
    />
  ));
}
