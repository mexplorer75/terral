import { useEffect, useState } from "react";
import { BRAND } from "../brand";
import type { LonLat } from "../geo/frame";
import { MapView } from "../map/MapView";
import type { BaseLayer } from "../map/style";

const BASES: [BaseLayer, string][] = [
  ["foto", "Foto aérea"],
  ["mapa", "Mapa"],
];

const degrees = (v: number, positive: string, negative: string) =>
  `${Math.abs(v).toLocaleString("es-ES", { minimumFractionDigits: 5, maximumFractionDigits: 5 })}° ${v >= 0 ? positive : negative}`;

function useServerDown() {
  const [down, setDown] = useState(false);
  useEffect(() => {
    const ctl = new AbortController();
    fetch("/api/health", { signal: ctl.signal })
      .then((r) => setDown(!r.ok))
      .catch(() => {
        if (!ctl.signal.aborted) setDown(true);
      });
    return () => ctl.abort();
  }, []);
  return down;
}

export function Shell() {
  const [base, setBase] = useState<BaseLayer>("foto");
  const [point, setPoint] = useState<LonLat>([-3.53, 36.7585]);
  const down = useServerDown();

  return (
    <main className="shell">
      <MapView base={base} onPointer={setPoint} />
      <header className="brand">
        <img src="/marca.svg" alt="" width="40" height="40" />
        <h1>{BRAND}</h1>
      </header>
      <fieldset className="bases">
        <legend className="sr-only">Fondo del mapa</legend>
        {BASES.map(([id, label]) => (
          <label key={id}>
            <input type="radio" name="base" checked={base === id} onChange={() => setBase(id)} />
            <span>{label}</span>
          </label>
        ))}
      </fieldset>
      <p className="coords">
        <span>{degrees(point[1], "N", "S")}</span>
        <span>{degrees(point[0], "E", "O")}</span>
      </p>
      {down && (
        <p className="notice" role="status">
          El servidor de {BRAND} no responde. El mapa funciona, pero no se pueden generar parcelas.
        </p>
      )}
    </main>
  );
}
