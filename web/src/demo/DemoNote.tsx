import { useState } from "react";
import { REPO } from "../brand";
import { restart } from "./storage";

/** Qué es la demo, cómo dejarla como estaba y dónde está el código. */
export function DemoNote() {
  const [asking, setAsking] = useState(false);
  const [done, setDone] = useState(false);
  const clear = () => {
    restart();
    setAsking(false);
    setDone(true);
  };
  return (
    <>
      <p className="muted">
        Esto es una demo. Toca lo que quieras: tus cambios se quedan en este navegador y nadie más los ve.
      </p>
      {asking ? (
        <div className="confirm">
          <p>Se borra todo lo que has cambiado en las fincas.</p>
          <div className="row">
            <button type="button" onClick={() => setAsking(false)}>
              Cancelar
            </button>
            <button type="button" className="danger" onClick={clear}>
              Borrar cambios
            </button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => setAsking(true)}>
          Empezar de nuevo
        </button>
      )}
      <p className="muted" role="status">
        {done && "Las fincas están como al principio."}
      </p>
      <p>
        Para buscar y dibujar tu propia parcela, <a href={REPO}>instala Terral desde GitHub</a>. El código es
        libre.
      </p>
    </>
  );
}
