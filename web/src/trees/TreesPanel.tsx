import type { TreesState } from "./useTrees";

const number = (n: number) => n.toLocaleString("es-ES", { useGrouping: "always" });
const count = (n: number) => `${number(n)} ${n === 1 ? "árbol" : "árboles"}`;

interface Props {
  state: TreesState;
  shown: boolean;
  onShow: (shown: boolean) => void;
  onEdit: () => void;
}

/** Cuántos árboles hay, de dónde sale cada dato, un interruptor para quitarlos y la entrada para corregirlos. */
export function TreesPanel({ state, shown, onShow, onEdit }: Props) {
  const { trees, error, edits } = state;
  if (error) {
    return (
      <div className="trees">
        <p className="error" role="alert">
          {error}
        </p>
        <button type="button" onClick={state.retry}>
          Buscar los árboles otra vez
        </button>
      </div>
    );
  }
  if (!trees) return <p className="muted">Buscando árboles en la foto…</p>;
  const measured = trees.filter((t) => t.measured).length;
  const rest = edits.length ? "estimada o puesta a mano" : "estimada por el ancho de la copa";
  const source =
    measured === trees.length
      ? "Altura del LiDAR del IGN."
      : measured
        ? `Altura del LiDAR del IGN en ${number(measured)}; en el resto, ${rest}.`
        : `Altura ${rest}.`;
  return (
    <div className="trees">
      {trees.length ? (
        <label className="check">
          <input type="checkbox" checked={shown} onChange={(e) => onShow(e.target.checked)} />
          {count(trees.length)}
        </label>
      ) : (
        <p className="muted">{edits.length ? "No queda ningún árbol." : "No se ven árboles en la foto."}</p>
      )}
      {trees.length > 0 && (
        <p className="muted small">
          Buscados en la foto aérea: puede faltar o sobrar alguno. {source}
          {edits.length > 0 &&
            ` ${number(edits.length)} ${edits.length === 1 ? "corrección tuya" : "correcciones tuyas"}.`}
        </p>
      )}
      <button type="button" onClick={onEdit}>
        Corregir árboles
      </button>
    </div>
  );
}
