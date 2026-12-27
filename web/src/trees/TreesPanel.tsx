import type { Tree } from "./api";

const count = (n: number) => `${n.toLocaleString("es-ES")} ${n === 1 ? "árbol" : "árboles"}`;

interface Props {
  trees: Tree[] | null;
  error: string | null;
  shown: boolean;
  onShow: (shown: boolean) => void;
  onRetry: () => void;
}

/** Cuántos árboles se han visto en la foto, de dónde sale su altura y un interruptor para quitarlos. */
export function TreesPanel({ trees, error, shown, onShow, onRetry }: Props) {
  if (error) {
    return (
      <div className="trees">
        <p className="error" role="alert">
          {error}
        </p>
        <button type="button" onClick={onRetry}>
          Buscar los árboles otra vez
        </button>
      </div>
    );
  }
  if (!trees) return <p className="muted trees-search">Buscando árboles en la foto…</p>;
  if (!trees.length) return <p className="muted">No se ven árboles en la foto.</p>;
  const measured = trees.filter((t) => t.measured).length;
  return (
    <div className="trees">
      <label>
        <input type="checkbox" checked={shown} onChange={(e) => onShow(e.target.checked)} />
        {count(trees.length)}
      </label>
      <p className="muted small">
        Buscados en la foto aérea: puede faltar o sobrar alguno.{" "}
        {measured
          ? `Altura del LiDAR del IGN en ${measured.toLocaleString("es-ES")}; en el resto, estimada.`
          : "Altura estimada por el ancho de la copa."}
      </p>
    </div>
  );
}
