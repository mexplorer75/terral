import { useEffect, useState } from "react";
import type { Parcel } from "../parcels/api";
import { formatDecimal } from "../parcels/draft";
import { Facts } from "../ui/Facts";
import { getTerrain, type Terrain } from "./api";

/** Altitud y pendiente de una parcela guardada. La primera vez el servidor las pide al IGN. */
export function ReliefFacts({ parcel }: { parcel: Parcel }) {
  const [terrain, setTerrain] = useState<Terrain | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  // `attempt` solo sirve para volver a pedirlo.
  useEffect(() => {
    const ctl = new AbortController();
    setTerrain(null);
    setError(null);
    getTerrain(parcel.id, ctl.signal).then(setTerrain, (e: Error) => {
      if (!ctl.signal.aborted) setError(e.message);
    });
    return () => ctl.abort();
  }, [parcel.id, parcel.boundary, attempt]);

  if (error) {
    return (
      <>
        <p className="error" role="alert">
          {error}
        </p>
        <button type="button" onClick={() => setAttempt((n) => n + 1)}>
          Reintentar
        </button>
      </>
    );
  }
  if (!terrain) {
    return (
      <p className="muted" role="status">
        Trayendo el relieve del IGN…
      </p>
    );
  }
  const { relief, source_cell_m, attribution } = terrain;
  if (!relief) return <p className="muted">El IGN no tiene el relieve completo de esta parcela.</p>;
  const { lowest_m, highest_m, slope_pct } = relief;
  return (
    <>
      <Facts
        rows={[
          ["Altitud", `${formatDecimal(lowest_m)} a ${formatDecimal(highest_m)} m`],
          ["Desnivel", `${formatDecimal(highest_m - lowest_m, 1)} m`],
          ["Pendiente media", `${formatDecimal(slope_pct)} %`],
        ]}
      />
      <p className="muted small">
        Relieve del IGN con un dato cada {source_cell_m} m: no recoge muros ni escalones estrechos.{" "}
        {attribution}
      </p>
    </>
  );
}
