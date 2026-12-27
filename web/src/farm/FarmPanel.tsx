import { useEffect } from "react";
import { formatDecimal } from "../parcels/draft";
import type { Item, Kind } from "./api";
import { LABEL, sizeOf } from "./items";
import type { FarmState } from "./useFarm";

const KINDS: Kind[] = ["camino", "balsa", "caseta", "valla", "bancal"];
const HINTS: Record<Kind, string> = {
  camino: "Toca el suelo a lo largo del camino, de punta a punta.",
  balsa: "Toca el borde de la balsa, punto a punto.",
  caseta: "Toca el centro de la caseta.",
  valla: "Toca el suelo por donde va la valla. Para cerrarla, toca el primer punto.",
  bancal:
    "Dibuja una línea a lo largo del borde del bancal: ahí irá el muro, con el terreno llano arriba y abajo.",
};

type Slider = [label: string, key: string, min: number, max: number, step: number, unit: string];
const SLIDERS: Record<Kind, Slider[]> = {
  camino: [["Ancho", "width_m", 1, 15, 0.1, " m"]],
  balsa: [["Borde", "height_m", 0.5, 6, 0.1, " m"]],
  caseta: [
    ["Ancho", "width_m", 1.5, 30, 0.1, " m"],
    ["Largo", "length_m", 1.5, 60, 0.1, " m"],
    ["Alto", "height_m", 2, 8, 0.1, " m"],
    ["Giro", "angle_deg", 0, 360, 1, "°"],
  ],
  valla: [["Alto", "height_m", 0.5, 3, 0.1, " m"]],
  // En el cero, el alto sale solo.
  bancal: [["Alto", "height_m", 0, 6, 0.1, " m"]],
};
const CHOICES: Partial<Record<Kind, [key: string, options: [value: string, label: string][]]>> = {
  camino: [
    "surface",
    [
      ["tierra", "Tierra"],
      ["grava", "Grava"],
      ["hormigon", "Hormigón"],
    ],
  ],
  balsa: [
    "edge",
    [
      ["lamina", "Lámina"],
      ["hormigon", "Hormigón"],
    ],
  ],
  caseta: [
    "roof",
    [
      ["teja", "Teja"],
      ["chapa", "Chapa"],
      ["plana", "Plana"],
    ],
  ],
  bancal: [
    "edge",
    [
      ["muro", "Muro"],
      ["talud", "Talud"],
    ],
  ],
};

/** Panel para dibujar y cambiar lo construido. Mientras está abierto sustituye al de la escena. */
export function FarmPanel({ farm }: { farm: FarmState }) {
  const { draft, selected, items } = farm;

  // Sin lista de dependencias: así las teclas usan siempre el estado de ahora.
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      const back = key === "delete" || key === "backspace";
      if (e.ctrlKey || e.metaKey) {
        if (key !== "z" && key !== "y") return;
        e.preventDefault();
        if (draft) {
          if (key === "z" && !e.shiftKey) farm.dropPoint();
        } else if (key === "y" || e.shiftKey) farm.redo();
        else farm.undo();
      } else if (key === "escape") {
        if (draft) farm.cancel();
        else if (selected) farm.choose(null);
        else farm.close();
      } else if (back && draft) farm.dropPoint();
      else if (back && selected) farm.remove();
      else if (key === "enter" && draft && !(e.target instanceof HTMLButtonElement)) farm.finish();
    };
    addEventListener("keydown", keys);
    return () => removeEventListener("keydown", keys);
  });

  if (draft)
    return (
      <div className="panel tree-edit farm">
        <h2>{LABEL[draft.kind]}</h2>
        <p className={farm.crossed ? "hint" : "muted"}>
          {farm.crossed ? "El borde se cruza. Quita o mueve un punto." : HINTS[draft.kind]}
        </p>
        {draft.kind === "valla" && draft.points.length === 0 && (
          <button type="button" onClick={farm.followRing}>
            Seguir toda la linde
          </button>
        )}
        {draft.kind !== "caseta" && (
          <div className="row">
            <button type="button" onClick={farm.dropPoint} disabled={!draft.points.length}>
              Quitar punto
            </button>
            <button type="button" className="primary" onClick={farm.finish} disabled={!farm.ready}>
              Terminar
            </button>
          </div>
        )}
        <button type="button" onClick={farm.cancel}>
          Cancelar
        </button>
      </div>
    );

  return (
    <div className="panel tree-edit farm">
      {selected ? <Chosen farm={farm} item={selected} /> : <List farm={farm} />}
      {farm.saveError ? (
        <>
          <p className="error" role="alert">
            No se han guardado los cambios. {farm.saveError}
          </p>
          <button type="button" onClick={farm.save}>
            Guardar otra vez
          </button>
        </>
      ) : (
        <p className="muted small" role="status">
          {farm.dirty ? "Guardando…" : items.length ? "Cambios guardados." : "Los cambios se guardan solos."}
        </p>
      )}
      <div className="finish">
        <button type="button" onClick={farm.undo} disabled={!farm.canUndo}>
          Deshacer
        </button>
        <button type="button" onClick={farm.redo} disabled={!farm.canRedo}>
          Rehacer
        </button>
        <button type="button" className="primary" onClick={selected ? () => farm.choose(null) : farm.close}>
          {selected ? "Listo" : "Hecho"}
        </button>
      </div>
    </div>
  );
}

function List({ farm }: { farm: FarmState }) {
  return (
    <>
      <h2>Finca</h2>
      <p className="muted">
        Elige qué quieres dibujar{farm.items.length > 0 && " o toca algo para cambiarlo"}.
      </p>
      <div className="kinds">
        {KINDS.map((k) => (
          <button key={k} type="button" onClick={() => farm.draw(k)}>
            {LABEL[k]}
          </button>
        ))}
      </div>
      {farm.items.length > 0 && (
        <ul className="list">
          {farm.items.map((i) => (
            <li key={i.id}>
              <button type="button" onClick={() => farm.choose(i.id)}>
                <span>{LABEL[i.kind]}</span>
                <span className="muted">{sizeOf(i)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

const zero = (i: Item, unit: string) => (i.kind === "bancal" ? "Auto" : `0${unit}`);

function Chosen({ farm, item }: { farm: FarmState; item: Item }) {
  const values = item as unknown as Record<string, number | string>;
  const [key, options] = CHOICES[item.kind] ?? ["", []];
  return (
    <>
      <h2>
        {LABEL[item.kind]} <span className="muted">{sizeOf(item)}</span>
      </h2>
      <div className="chosen">
        <p className="muted">
          {item.kind === "caseta"
            ? "Arrastra el punto para moverla."
            : "Arrastra los puntos para cambiar la forma."}
        </p>
        {options.length > 0 && (
          <div className="row">
            {options.map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={values[key] === value}
                onClick={() => farm.change({ [key]: value })}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        {SLIDERS[item.kind].map(([label, field, min, max, step, unit]) => (
          <label key={field} className="slider">
            <span>{label}</span>
            <span className="value">
              {values[field] ? `${formatDecimal(values[field] as number, 1)}${unit}` : zero(item, unit)}
            </span>
            <input
              type="range"
              min={min}
              max={max}
              step={step}
              value={values[field] ?? 0}
              onChange={(e) =>
                farm.change(
                  { [field]: e.target.valueAsNumber || (item.kind === "bancal" ? null : 0) },
                  `${field}-${item.id}`,
                )
              }
            />
          </label>
        ))}
      </div>
      <button type="button" className="danger" onClick={farm.remove}>
        Quitar {LABEL[item.kind].toLowerCase()}
      </button>
    </>
  );
}
