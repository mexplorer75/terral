import { Canvas, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Texture } from "three";
import { localFrame } from "../geo/frame";
import type { Parcel } from "../parcels/api";
import { getHeights, getPhoto, getTerrain } from "../terrain/api";
import { type CameraApi, CameraRig } from "./CameraRig";
import { Ground } from "./Ground";
import { HeightField } from "./heightField";
import { photoTexture } from "./photo";
import { Sky } from "./Sky";
import "./scene.css";

interface World {
  field: HeightField;
  attribution: string;
}

/** Afina la foto vista de lado y la suelta de la gráfica al cambiarla. */
function useTexture(texture: Texture | null) {
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    if (!texture) return;
    texture.anisotropy = gl.capabilities.getMaxAnisotropy();
    texture.needsUpdate = true;
    invalidate();
    return () => texture.dispose();
  }, [texture, gl, invalidate]);
}

function Content(props: Parameters<typeof Ground>[0]) {
  useTexture(props.photo);
  return <Ground {...props} />;
}

export default function Scene({ parcel, onClose }: { parcel: Parcel; onClose: () => void }) {
  const [world, setWorld] = useState<World | null>(null);
  const [photo, setPhoto] = useState<Texture | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const needle = useRef<SVGSVGElement>(null);
  const camera = useRef<CameraApi>(null);

  const ring = useMemo(() => {
    const frame = localFrame(parcel.origin);
    return parcel.boundary.coordinates[0].map((p) => frame.toScene(p));
  }, [parcel]);

  // `attempt` solo sirve para volver a pedirlo.
  useEffect(() => {
    const ctl = new AbortController();
    const { signal } = ctl;
    setError(null);
    (async () => {
      const terrain = await getTerrain(parcel.id, signal);
      const field = new HeightField(terrain, await getHeights(parcel.id, terrain, signal));
      if (signal.aborted) return;
      setWorld({ field, attribution: terrain.attribution });
      // El terreno se ve ya; la foto llega después.
      const blob = await getPhoto(parcel.id, terrain, signal);
      const texture = await photoTexture(blob, terrain, ring, 4096);
      if (signal.aborted) texture.dispose();
      else setPhoto(texture);
    })().catch((e: Error) => {
      if (!signal.aborted) setError(e.message);
    });
    return () => {
      ctl.abort();
      setWorld(null);
      setPhoto(null);
    };
  }, [parcel, ring, attempt]);

  const status = error
    ? null
    : !world
      ? "Levantando el terreno…"
      : !photo
        ? "Colocando la foto aérea…"
        : null;

  return (
    <section className="scene" aria-label={`${parcel.name} en 3D`}>
      <Canvas
        flat
        shadows="percentage"
        frameloop="demand"
        dpr={[1, 2]}
        camera={{ fov: 45, near: 0.5, far: 20000 }}
      >
        <Sky />
        {world && (
          <>
            <Content field={world.field} ring={ring} photo={photo} />
            <CameraRig field={world.field} ring={ring} needle={needle} api={camera} />
          </>
        )}
      </Canvas>
      <div className="panel">
        <h2>{parcel.name}</h2>
        {error && (
          <>
            <p className="error" role="alert">
              {error}
            </p>
            <button type="button" onClick={() => setAttempt((n) => n + 1)}>
              Reintentar
            </button>
          </>
        )}
        {status && (
          <p className="muted" role="status">
            {status}
          </p>
        )}
        <button type="button" className="primary" onClick={onClose}>
          Volver al mapa
        </button>
      </div>
      {world && (
        <>
          <button
            type="button"
            className="compass"
            aria-label="Poner el norte arriba"
            title="Poner el norte arriba"
            onClick={() => camera.current?.north()}
          >
            <svg ref={needle} viewBox="0 0 40 40" aria-hidden="true">
              <path className="to-north" d="M20 5 26 20H14Z" />
              <path className="to-south" d="M20 35 14 20h12Z" />
            </svg>
          </button>
          <p className="scene-help">
            <span className="with-mouse">
              Arrastra para girar, con el botón derecho para moverte y usa la rueda para acercarte. También W
              A S D, y Q E para girar.
            </span>
            <span className="with-touch">Un dedo gira. Dos dedos mueven y acercan.</span>
          </p>
          <p className="scene-source">Relieve y foto: {world.attribution}</p>
        </>
      )}
    </section>
  );
}
