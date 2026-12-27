import { type FormEvent, type ReactNode, useState } from "react";
import { DEMO } from "../brand";
import { DemoNote } from "../demo/DemoNote";
import type { Parcel } from "../parcels/api";
import { canClose, type Draft, formatArea, formatLength, measure, type Shape } from "../parcels/draft";
import { ReliefFacts } from "../terrain/ReliefFacts";
import { Facts } from "./Facts";

const ErrorText = ({ children }: { children: ReactNode }) => (
  <p className="error" role="alert">
    {children}
  </p>
);

/** Siempre presente, aunque vacío: así los lectores de pantalla leen el texto cuando llega. */
const Notice = ({ children }: { children: string | null }) => (
  <p className="notice" role="status">
    {children}
  </p>
);

interface ListProps {
  parcels: Parcel[] | null;
  error: string | null;
  notice: string | null;
  onRetry: () => void;
  onOpen: (id: number) => void;
  onNew: () => void;
}

export function ListPanel({ parcels, error, notice, onRetry, onOpen, onNew }: ListProps) {
  return (
    <section className="panel" aria-label="Parcelas">
      <h2>Parcelas</h2>
      {error && (
        <>
          <ErrorText>{error}</ErrorText>
          <button type="button" onClick={onRetry}>
            Reintentar
          </button>
        </>
      )}
      <Notice>{notice}</Notice>
      {!parcels && !error && <p className="muted">Cargando…</p>}
      {parcels?.length === 0 && (
        <p className="muted">Acerca el mapa a tu finca y dibuja su contorno sobre la foto aérea.</p>
      )}
      {parcels && parcels.length > 0 && (
        <ul className="list">
          {parcels.map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => onOpen(p.id)}>
                <span>{p.name}</span>
                <span className="muted">{formatArea(p.area_m2)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {DEMO ? (
        <DemoNote />
      ) : (
        parcels && (
          <button type="button" className="primary" onClick={onNew}>
            Dibujar parcela
          </button>
        )
      )}
    </section>
  );
}

interface DetailProps {
  parcel: Parcel;
  onBack: () => void;
  onOpen3d: () => void;
  onEdit: () => void;
  onDelete: () => Promise<void>;
}

export function DetailPanel({ parcel, onBack, onOpen3d, onEdit, onDelete }: DetailProps) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      await onDelete();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <section className="panel" aria-label={parcel.name}>
      <button type="button" className="link" onClick={onBack}>
        Todas las parcelas
      </button>
      <h2>{parcel.name}</h2>
      <Facts
        rows={[
          ["Superficie", formatArea(parcel.area_m2)],
          ["Perímetro", formatLength(parcel.perimeter_m)],
          ["Largo y ancho", `${formatLength(parcel.length_m)} × ${formatLength(parcel.width_m)}`],
        ]}
      />
      <div className="relief">
        <ReliefFacts parcel={parcel} />
      </div>
      <button type="button" className="primary" onClick={onOpen3d}>
        Ver en 3D
      </button>
      {error && <ErrorText>{error}</ErrorText>}
      {asking ? (
        <div className="confirm">
          <p>
            ¿Borrar «{parcel.name}»? Se borran también sus árboles corregidos, lo dibujado en la finca, sus
            sensores y sus lecturas. No se puede deshacer.
          </p>
          <div className="row">
            <button type="button" onClick={() => setAsking(false)} disabled={busy}>
              Conservar
            </button>
            <button type="button" className="danger" onClick={remove} disabled={busy}>
              Borrar
            </button>
          </div>
        </div>
      ) : (
        // Otro contorno necesitaría otro relieve y otra foto, y la demo no puede pedirlos.
        !DEMO && (
          <div className="row">
            <button type="button" onClick={onEdit}>
              Editar
            </button>
            <button type="button" onClick={() => setAsking(true)}>
              Borrar
            </button>
          </div>
        )
      )}
    </section>
  );
}

interface DrawProps {
  isNew: boolean;
  initialName: string;
  notice: string | null;
  draft: Draft;
  shape: Shape;
  onUndo: () => void;
  onRedo: () => void;
  onAddCrosshair: () => void;
  onClose: () => void;
  onCancel: () => void;
  onSave: (name: string) => Promise<void>;
}

export function DrawPanel(props: DrawProps) {
  const { isNew, initialName, draft, shape } = props;
  const [name, setName] = useState(initialName);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { area, perimeter, problem } = measure(shape);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await props.onSave(name.trim());
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <form className="panel" onSubmit={save} aria-label={isNew ? "Parcela nueva" : "Editar parcela"}>
      <h2>{isNew ? "Parcela nueva" : "Editar parcela"}</h2>
      <Facts
        rows={[
          ["Superficie", formatArea(area)],
          ["Perímetro", formatLength(perimeter)],
        ]}
      />
      <Notice>{props.notice}</Notice>
      <p className={problem && shape.closed ? "hint" : "muted"}>
        {problem ?? (
          <>
            Arrastra las esquinas para ajustar.{" "}
            <span className="with-mouse">Clic derecho o Supr quita una.</span>
            <span className="with-touch">Mantén pulsada una para quitarla.</span>
          </>
        )}
      </p>
      <div className="row">
        <button type="button" onClick={props.onUndo} disabled={draft.past.length === 0}>
          Deshacer
        </button>
        <button type="button" onClick={props.onRedo} disabled={draft.future.length === 0}>
          Rehacer
        </button>
      </div>
      {!shape.closed && (
        <div className="row">
          <button type="button" onClick={props.onAddCrosshair}>
            Esquina en la mira
          </button>
          <button type="button" onClick={props.onClose} disabled={!canClose(shape)}>
            Cerrar contorno
          </button>
        </div>
      )}
      <label className="field">
        Nombre
        <input
          name="nombre"
          value={name}
          maxLength={80}
          autoComplete="off"
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      {error && <ErrorText>{error}</ErrorText>}
      <div className="row">
        <button type="button" onClick={props.onCancel} disabled={busy}>
          {draft.past.length ? "Descartar" : "Cancelar"}
        </button>
        <button type="submit" className="primary" disabled={busy || problem !== null || !name.trim()}>
          {busy ? "Guardando…" : "Guardar"}
        </button>
      </div>
    </form>
  );
}
