import { type PointerEvent, type RefObject, useRef } from "react";
import { AVATARS, type Who } from "./avatars";
import type { Orders } from "./walk";
import "./walk.css";

interface Props {
  state: "preparando" | "listo" | "sin-sitio";
  who: Who;
  onWho: (who: Who) => void;
  /** Aquí se escribe la altura del que vuela, sin pasar por React. */
  meter: RefObject<HTMLParagraphElement | null>;
  first: boolean;
  onView: () => void;
  onLeave: () => void;
}

/** Lo que se puede hacer mientras se camina. */
export function WalkPanel({ state, who, onWho, meter, first, onView, onLeave }: Props) {
  return (
    <section className="panel walk" aria-label="Recorrer la finca">
      {state === "preparando" && (
        <p role="status">{who === "pajaro" ? "Echando a volar…" : "Bajando a la finca…"}</p>
      )}
      {state === "sin-sitio" && (
        <p className="error" role="alert">
          No hay ningún sitio libre donde ponerse dentro de la parcela.
        </p>
      )}
      {state === "listo" && (
        <div className="row pair who">
          {(Object.keys(AVATARS) as Who[]).map((id) => (
            <button key={id} type="button" aria-pressed={who === id} onClick={() => who !== id && onWho(id)}>
              {AVATARS[id].label}
            </button>
          ))}
        </div>
      )}
      {who === "pajaro" && state === "listo" && <p ref={meter} className="muted small" />}
      <div className="row pair">
        {state === "listo" && (
          <button type="button" onClick={onView}>
            {first ? "Ver desde detrás" : "Ver con sus ojos"}
          </button>
        )}
        <button type="button" className="primary" onClick={onLeave}>
          {who === "pajaro" ? "Dejar de volar" : "Dejar de caminar"}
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
    orders.current = {
      ...orders.current,
      ahead: (-y * k) / REACH,
      right: (x * k) / REACH,
      run: far > RUN_FROM,
    };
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

/** Subir y bajar con el dedo. */
export function Lift({ orders, onMove }: { orders: RefObject<Orders>; onMove: () => void }) {
  const set = (up: number) => {
    orders.current = { ...orders.current, up };
    onMove();
  };
  return (
    <div className="lift">
      {(
        [
          ["Subir", 1, "M6 15 12 8l6 7"],
          ["Bajar", -1, "M6 9l6 7 6-7"],
        ] as const
      ).map(([label, up, path]) => (
        <button
          key={label}
          type="button"
          aria-label={label}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            set(up);
          }}
          onLostPointerCapture={() => set(0)}
          onContextMenu={(e) => e.preventDefault()}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d={path} />
          </svg>
        </button>
      ))}
    </div>
  );
}
