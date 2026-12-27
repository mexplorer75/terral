import { type FormEvent, type ReactNode, useEffect, useState } from "react";
import { DEMO } from "../brand";
import type { SceneXZ } from "../geo/frame";
import { Facts } from "../ui/Facts";
import { createSensor, deleteSensor, renewKey, type Sensor, updateSensor } from "./api";
import { agoOf, command, readingOf } from "./format";
import type { SensorsState } from "./useSensors";

export type View =
  | { at: "lista" }
  | { at: "nuevo" }
  | { at: "ficha"; id: number }
  | { at: "editar"; id: number }
  | { at: "clave"; sensor: Sensor; value: string };

interface Props {
  parcelId: number;
  state: SensorsState;
  view: View;
  onView: (view: View) => void;
  /** Sitio elegido tocando el suelo. */
  spot: SceneXZ | null;
  outside: boolean;
  /** Tipo que se está dando de alta, para enseñar su aparato. */
  onKind: (kind: string) => void;
  onDone: () => void;
}

/** Panel de sensores: lista, ficha, alta, cambios y clave de cada aparato. */
export function SensorPanel(props: Props) {
  const { state, view, onView, onDone } = props;
  const list = () => onView({ at: "lista" });
  const sensor = "id" in view ? state.sensors?.find((s) => s.id === view.id) : undefined;

  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      // La clave no se puede volver a ver: no se cierra con una tecla suelta.
      if (e.key !== "Escape" || view.at === "clave") return;
      if (view.at === "lista") onDone();
      else onView(view.at === "editar" ? { at: "ficha", id: view.id } : { at: "lista" });
    };
    addEventListener("keydown", keys);
    return () => removeEventListener("keydown", keys);
  }, [view, onView, onDone]);

  if (view.at === "clave") return <KeyCard view={view} onView={onView} />;
  if (view.at === "nuevo") return <Form key="nuevo" {...props} />;
  if (view.at === "editar" && sensor) return <Form key={sensor.id} {...props} sensor={sensor} />;
  if (view.at === "ficha" && sensor) return <Card key={sensor.id} {...props} sensor={sensor} />;

  return (
    <div className="panel sensors">
      <h2>Sensores</h2>
      {"id" in view && state.sensors && <p className="hint">Ese sensor ya no existe.</p>}
      {state.error && (
        <>
          <Alert>{state.error}</Alert>
          <button type="button" onClick={state.retry}>
            Reintentar
          </button>
        </>
      )}
      {state.sensors?.length === 0 && (
        <p className="muted">Coloca cada aparato donde está en el campo. Sus lecturas las envía él.</p>
      )}
      {state.sensors && state.sensors.length > 0 && (
        <ul className="list">
          {state.sensors.map((s) => (
            <li key={s.id}>
              <button type="button" onClick={() => onView({ at: "ficha", id: s.id })}>
                <span>{s.name}</span>
                <span className="muted">{readingOf(s)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <button type="button" onClick={() => onView({ at: "nuevo" })} disabled={!state.kinds.length}>
        Añadir sensor
      </button>
      <button type="button" className="primary" onClick={"id" in view ? list : onDone}>
        {"id" in view ? "Ver la lista" : "Hecho"}
      </button>
    </div>
  );
}

function Alert({ children }: { children: ReactNode }) {
  return (
    <p className="error" role="alert">
      {children}
    </p>
  );
}

/** Ejecuta algo que puede fallar: bloquea los botones mientras y guarda el error para enseñarlo. */
function useTask() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (task: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await task();
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };
  return { busy, error, run };
}

function Form({ parcelId, state, spot, outside, onKind, onView, sensor }: Props & { sensor?: Sensor }) {
  const [name, setName] = useState(sensor?.name ?? "");
  const [kind, setKind] = useState(sensor?.kind ?? state.kinds[0]?.kind ?? "");
  const { busy, error, run } = useTask();

  const save = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      if (sensor) {
        const [x, z] = spot ?? [sensor.x, sensor.z];
        state.put(await updateSensor(sensor.id, { name: name.trim(), x, z }));
        onView({ at: "ficha", id: sensor.id });
      } else if (spot) {
        const made = await createSensor(parcelId, { name: name.trim(), kind, x: spot[0], z: spot[1] });
        state.put(made.sensor);
        onView(
          DEMO ? { at: "ficha", id: made.sensor.id } : { at: "clave", sensor: made.sensor, value: made.key },
        );
      }
    });
  };

  const hint = sensor
    ? "Toca el suelo si quieres cambiarlo de sitio."
    : spot
      ? "Toca otro punto si quieres cambiarlo de sitio."
      : "Toca el suelo donde está el aparato.";
  return (
    <form className="panel sensors" onSubmit={save} aria-label={sensor ? "Editar sensor" : "Sensor nuevo"}>
      <h2>{sensor ? "Editar sensor" : "Sensor nuevo"}</h2>
      <p className={outside ? "hint" : "muted"}>
        {outside ? "Eso queda fuera de la linde. Toca dentro de la línea azul." : hint}
      </p>
      {!sensor && (
        <label className="field">
          Qué mide
          <select
            value={kind}
            onChange={(e) => {
              setKind(e.target.value);
              onKind(e.target.value);
            }}
          >
            {state.kinds.map((k) => (
              <option key={k.kind} value={k.kind}>
                {k.label}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="field">
        Nombre
        <input value={name} maxLength={60} autoComplete="off" onChange={(e) => setName(e.target.value)} />
      </label>
      {error && <Alert>{error}</Alert>}
      <div className="row">
        <button
          type="button"
          onClick={() => onView(sensor ? { at: "ficha", id: sensor.id } : { at: "lista" })}
          disabled={busy}
        >
          Cancelar
        </button>
        <button type="submit" className="primary" disabled={busy || !name.trim() || !(sensor || spot)}>
          {busy ? "Guardando…" : "Guardar"}
        </button>
      </div>
    </form>
  );
}

const ASK = {
  borrar: ["Se borran también sus lecturas. No se puede deshacer.", "Borrar"],
  clave: ["La clave de ahora dejará de valer y habrá que poner la nueva en el aparato.", "Crear clave"],
} as const;

function Card({ state, onView, sensor }: Props & { sensor: Sensor }) {
  const [asking, setAsking] = useState<keyof typeof ASK | null>(null);
  const { busy, error, run } = useTask();
  const { last } = sensor;

  const confirm = () =>
    run(async () => {
      if (asking === "borrar") {
        await deleteSensor(sensor.id);
        onView({ at: "lista" });
        state.drop(sensor.id);
      } else {
        const { key } = await renewKey(sensor.id);
        onView({ at: "clave", sensor, value: key });
      }
    });

  return (
    <section className="panel sensors" aria-label={sensor.name}>
      <button type="button" className="link" onClick={() => onView({ at: "lista" })}>
        Todos los sensores
      </button>
      <h2>{sensor.name}</h2>
      <Facts
        rows={
          last
            ? [
                [sensor.label, readingOf(sensor)],
                ["Medido", agoOf(last.at, state.now)],
              ]
            : [["Mide", sensor.label]]
        }
      />
      {!last && (
        <p className="muted">
          {DEMO
            ? "Sin lecturas: en la demo no hay aparatos conectados."
            : "Sin lecturas: el aparato aún no ha enviado ninguna."}
        </p>
      )}
      {state.error && <Alert>No se puede comprobar si hay lecturas nuevas. {state.error}</Alert>}
      {error && <Alert>{error}</Alert>}
      {asking ? (
        <div className="confirm">
          <p>{ASK[asking][0]}</p>
          <div className="row">
            <button type="button" onClick={() => setAsking(null)} disabled={busy}>
              Cancelar
            </button>
            <button
              type="button"
              className={asking === "borrar" ? "danger" : "primary"}
              onClick={confirm}
              disabled={busy}
            >
              {ASK[asking][1]}
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="row">
            <button type="button" onClick={() => onView({ at: "editar", id: sensor.id })}>
              Editar
            </button>
            <button type="button" onClick={() => setAsking("borrar")}>
              Borrar
            </button>
          </div>
          {!DEMO && (
            <button type="button" className="link" onClick={() => setAsking("clave")}>
              Crear otra clave
            </button>
          )}
        </>
      )}
    </section>
  );
}

function KeyCard({ view, onView }: { view: View & { at: "clave" }; onView: (view: View) => void }) {
  const [copied, setCopied] = useState<"sí" | "no" | null>(null);
  const text = command(location.origin, view.sensor.id, view.value);
  const copy = () =>
    navigator.clipboard?.writeText(text).then(
      () => setCopied("sí"),
      () => setCopied("no"),
    ) ?? setCopied("no");
  return (
    <section className="panel sensors" aria-label="Clave del sensor">
      <h2>Clave de «{view.sensor.name}»</h2>
      <p>Guárdala ahora: no se puede volver a ver. El aparato la necesita para enviar sus lecturas.</p>
      <p className="muted small">Cambia VALOR por la medida, en {view.sensor.unit}.</p>
      <pre className="command">{text}</pre>
      {copied && (
        <p className="muted small" role="status">
          {copied === "sí" ? "Copiado." : "No se ha podido copiar. Selecciona el texto y cópialo."}
        </p>
      )}
      <button type="button" onClick={copy}>
        Copiar
      </button>
      <button type="button" className="primary" onClick={() => onView({ at: "ficha", id: view.sensor.id })}>
        Ya la he guardado
      </button>
    </section>
  );
}
