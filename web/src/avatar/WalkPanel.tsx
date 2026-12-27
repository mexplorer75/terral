import { type PointerEvent, type RefObject, useRef } from "react";
import type { Orders } from "./walk";
import "./walk.css";

interface Props {
  state: "preparando" | "listo" | "sin-sitio";
  first: boolean;
  onView: () => void;
  onLeave: () => void;
}

/** Lo que se puede hacer mientras se camina. */
export function WalkPanel({ state, first, onView, onLeave }: Props) {
  return (
    <section className="panel walk" aria-label="A pie">
      {state === "preparando" && <p role="status">Bajando a la finca…</p>}
      {state === "sin-sitio" && (
        <p className="error" role="alert">
          No hay ningún sitio libre donde ponerse dentro de la parcela.
        </p>
      )}
      <div className="row pair">
        {state === "listo" && (
          <button type="button" onClick={onView}>
            {first ? "Ver desde detrás" : "Ver con sus ojos"}
          </button>
        )}
        <button type="button" className="primary" onClick={onLeave}>
          Dejar de caminar
        </button>
      </div>
    </section>
  );
}

const REACH = 44; // píxeles que recorre la palanca
const RUN_FROM = 0.92; // llevada hasta el borde, corre

/** Palanca para el dedo. Escribe en `orders` sin pasar por React. */
export function Stick({ orders, onMove }: { orders: RefObject<Orders>; onMove: () => void }) {
  const knob = useRef<HTMLSpanElement>(null);
  const set = (x: number, y: number) => {
    const d = Math.hypot(x, y);
    const k = Math.min(1, REACH / (d || 1));
    const far = Math.min(1, d / REACH);
    orders.current = { ahead: (-y * k) / REACH, right: (x * k) / REACH, run: far > RUN_FROM };
    if (knob.current) knob.current.style.transform = `translate(${x * k}px, ${y * k}px)`;
    onMove();
  };
  const drag = (e: PointerEvent<HTMLDivElement>) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const b = e.currentTarget.getBoundingClientRect();
    set(e.clientX - b.x - b.width / 2, e.clientY - b.y - b.height / 2);
  };
  return (
    <div
      className="stick"
      aria-hidden="true"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        drag(e);
      }}
      onPointerMove={drag}
      onLostPointerCapture={() => set(0, 0)}
    >
      <span ref={knob} />
    </div>
  );
}
