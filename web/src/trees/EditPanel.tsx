import { useEffect } from "react";
import { formatDecimal } from "../parcels/draft";
import type { TreeSize } from "./api";
import type { SceneTree } from "./edits";
import type { Tool } from "./TreeEditor";
import type { TreesState } from "./useTrees";

const TOOLS: [Tool, string][] = [
  ["elegir", "Elegir"],
  ["añadir", "Añadir"],
  ["zona", "Zona"],
];
const HINTS: Record<Tool, string> = {
  elegir: "Toca un árbol para cambiarlo.",
  añadir: "Toca el suelo donde falta un árbol, dentro de la linde.",
  zona: "Arrastra un recuadro sobre los árboles que sobran.",
};

interface Props {
  state: TreesState;
  selected: SceneTree[];
  tool: Tool;
  outside: boolean;
  shown: boolean;
  onShow: (shown: boolean) => void;
  onTool: (tool: Tool) => void;
  onResize: (tree: SceneTree, to: Partial<TreeSize>, gesture: string) => void;
  onRemove: () => void;
  onDeselect: () => void;
  onDone: () => void;
}

/** Panel para corregir los árboles. Mientras está abierto sustituye al de la escena. */
export function EditPanel(props: Props) {
  const { state, selected, tool, shown, onRemove, onDeselect, onDone } = props;
  const { undo, redo, edits } = state;

  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if (e.ctrlKey || e.metaKey) {
        const step = key === "y" || (key === "z" && e.shiftKey) ? redo : key === "z" ? undo : null;
        if (!step) return;
        e.preventDefault();
        step();
      } else if (key === "escape") (selected.length ? onDeselect : onDone)();
      else if ((key === "delete" || key === "backspace") && selected.length) onRemove();
    };
    addEventListener("keydown", keys);
    return () => removeEventListener("keydown", keys);
  }, [undo, redo, selected, onRemove, onDeselect, onDone]);

  const [only] = selected;
  const slider = (label: string, value: number, min: number, max: number, set: (v: number) => void) => (
    <label className="slider">
      <span>{label}</span>
      <span className="value">{formatDecimal(value, 1)} m</span>
      <input
        type="range"
        min={min}
        max={Math.max(max, value)}
        step={0.1}
        value={value}
        onChange={(e) => set(e.target.valueAsNumber)}
      />
    </label>
  );

  return (
    <div className="panel tree-edit">
      <h2>Corregir árboles</h2>
      <div className="row">
        {TOOLS.map(([id, label]) => (
          <button key={id} type="button" aria-pressed={tool === id} onClick={() => props.onTool(id)}>
            {label}
          </button>
        ))}
      </div>
      {selected.length === 0 && (
        <p className={props.outside ? "hint" : "muted"}>
          {props.outside ? "Eso queda fuera de la linde. Toca dentro de la línea azul." : HINTS[tool]}
        </p>
      )}
      {selected.length === 1 && only && (
        <div className="chosen">
          <p className="muted">Arrástralo para moverlo.</p>
          {slider("Ancho", only.radius_m * 2, 0.6, 14, (v) =>
            props.onResize(only, { radius_m: v / 2 }, `ancho-${only.id}`),
          )}
          {slider("Altura", only.height_m, 0.5, 20, (v) =>
            props.onResize(only, { height_m: v }, `altura-${only.id}`),
          )}
        </div>
      )}
      {selected.length > 0 && (
        <button type="button" className="danger" onClick={onRemove}>
          {selected.length === 1 ? "Quitar árbol" : `Quitar ${formatDecimal(selected.length)} árboles`}
        </button>
      )}
      {selected.length === 0 && (
        <>
          <label className="check">
            <input type="checkbox" checked={shown} onChange={(e) => props.onShow(e.target.checked)} />
            Ver los árboles
          </label>
          {edits.length > 0 && (
            <button type="button" className="link" onClick={() => state.edit(() => [])}>
              Volver a lo detectado
            </button>
          )}
        </>
      )}
      {state.saveError ? (
        <>
          <p className="error" role="alert">
            No se han guardado los cambios. {state.saveError}
          </p>
          <button type="button" onClick={state.save}>
            Guardar otra vez
          </button>
        </>
      ) : (
        <p className="muted small" role="status">
          {state.dirty ? "Guardando…" : edits.length ? "Cambios guardados." : "Los cambios se guardan solos."}
        </p>
      )}
      <div className="finish">
        <button type="button" onClick={undo} disabled={!state.canUndo}>
          Deshacer
        </button>
        <button type="button" onClick={redo} disabled={!state.canRedo}>
          Rehacer
        </button>
        <button type="button" className="primary" onClick={onDone}>
          Hecho
        </button>
      </div>
    </div>
  );
}
