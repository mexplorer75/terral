import { Canvas, useThree } from "@react-three/fiber";
import type { Map as MapLibre } from "maplibre-gl";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Texture } from "three";
import { localFrame } from "../geo/frame";
import type { Parcel } from "../parcels/api";
import { getHeights, getPhoto, getTerrain, type Terrain } from "../terrain/api";
import { getTrees, type Tree } from "../trees/api";
import { Trees } from "../trees/Trees";
import { TreesPanel } from "../trees/TreesPanel";
import { type CameraApi, CameraRig, NEAR } from "./CameraRig";
import { Ground } from "./Ground";
import { HeightField } from "./heightField";
import { photoTexture } from "./photo";
import { poseOfMap } from "./pose";
import { Sky } from "./Sky";
import "./scene.css";

interface World {
  field: HeightField;
  terrain: Terrain;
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

const FOV = 45;
const PATIENCE_MS = 2500; // si la foto tarda más, se entra con el relieve solo

/** Espera a que el mapa acabe de moverse. */
async function settled(map: MapLibre) {
  // El encuadre se pide para el siguiente fotograma: hay que dejar que empiece.
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  if (map.isMoving()) await map.once("moveend");
}

export interface SceneProps {
  parcel: Parcel;
  map: MapLibre | null;
  /** Se está en 3D. Al pasar a `false` vuela al mapa y se esconde, pero conserva terreno y cámara. */
  active: boolean;
  onClose: () => void;
}

export default function Scene({ parcel, map, active, onClose }: SceneProps) {
  const [world, setWorld] = useState<World | null>(null);
  const [photo, setPhoto] = useState<Texture | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const needle = useRef<SVGSVGElement>(null);
  const [camera, setCamera] = useState<CameraApi | null>(null);
  const [photoAttempt, setPhotoAttempt] = useState(0);
  const [waited, setWaited] = useState(false);
  const [visible, setVisible] = useState(false);
  const root = useRef<HTMLElement>(null);
  const [trees, setTrees] = useState<Tree[] | null>(null);
  const [treesError, setTreesError] = useState<string | null>(null);
  const [treesAttempt, setTreesAttempt] = useState(0);
  const [showTrees, setShowTrees] = useState(true);

  const frame = useMemo(() => localFrame(parcel.origin), [parcel]);
  const ring = useMemo(() => parcel.boundary.coordinates[0].map((p) => frame.toScene(p)), [parcel, frame]);

  // `attempt` solo sirve para volver a pedirlo.
  useEffect(() => {
    const ctl = new AbortController();
    const { signal } = ctl;
    setError(null);
    (async () => {
      const terrain = await getTerrain(parcel.id, signal);
      const field = new HeightField(terrain, await getHeights(parcel.id, terrain, signal));
      if (signal.aborted) return;
      setWorld({ field, terrain });
    })().catch((e: Error) => {
      if (!signal.aborted) setError(e.message);
    });
    return () => {
      ctl.abort();
      setWorld(null);
      setVisible(false);
    };
  }, [parcel, attempt]);

  // La foto va aparte: si falla, se vuelve a pedir sin perder el terreno ni la cámara.
  useEffect(() => {
    if (!world) return;
    const ctl = new AbortController();
    const { signal } = ctl;
    setError(null);
    getPhoto(parcel.id, world.terrain, signal)
      .then((blob) => photoTexture(blob, world.terrain, ring, 4096))
      .then(
        (texture) => {
          if (signal.aborted) texture.dispose();
          else setPhoto(texture);
        },
        (e: Error) => {
          if (!signal.aborted) setError(e.message);
        },
      );
    const timer = setTimeout(() => setWaited(true), PATIENCE_MS);
    return () => {
      clearTimeout(timer);
      ctl.abort();
      setPhoto(null);
      setWaited(false);
    };
  }, [parcel, ring, world, photoAttempt]);

  // Se buscan en la foto: se piden cuando el servidor ya la tiene. Mientras, la escena se puede recorrer.
  const hasPhoto = photo !== null;
  useEffect(() => {
    if (!hasPhoto) return;
    const ctl = new AbortController();
    setTrees(null);
    setTreesError(null);
    getTrees(parcel.id, ctl.signal).then(setTrees, (e: Error) => {
      if (!ctl.signal.aborted) setTreesError(e.message);
    });
    return () => ctl.abort();
  }, [parcel, hasPhoto, treesAttempt]);

  const ready = photo !== null || error !== null || waited;
  useEffect(() => {
    if (!map || !camera || !ready) return;
    let cancelled = false;
    const mapView = () => {
      const { lng, lat } = map.getCenter();
      const center = frame.toScene([lng, lat]);
      return poseOfMap(
        { center, lat, zoom: map.getZoom(), bearing: map.getBearing(), pitch: map.getPitch() },
        camera.ground(...center),
        root.current?.clientHeight ?? innerHeight,
      );
    };
    (async () => {
      if (active) {
        await settled(map);
        if (cancelled) return;
        camera.enter(mapView());
        setVisible(true);
      } else if ((await camera.leave(mapView())) && !cancelled) setVisible(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [active, map, camera, ready, frame]);

  const status = error
    ? null
    : !world
      ? "Levantando el terreno…"
      : !photo
        ? "Colocando la foto aérea…"
        : null;

  return (
    <section
      ref={root}
      className={`scene${active ? " is-active" : ""}${visible ? " is-visible" : ""}`}
      aria-label={`${parcel.name} en 3D`}
      inert={!active}
    >
      <Canvas
        className="scene-canvas"
        flat
        shadows="percentage"
        frameloop="demand"
        dpr={[1, 2]}
        camera={{ fov: FOV, near: NEAR, far: 60000 }}
      >
        <Sky />
        {world && (
          <>
            <Content field={world.field} ring={ring} photo={photo} />
            {trees && showTrees && hasPhoto && <Trees trees={trees} field={world.field} />}
            <CameraRig field={world.field} ring={ring} needle={needle} onReady={setCamera} />
          </>
        )}
      </Canvas>
      {active && (
        <div className="panel">
          <h2>{parcel.name}</h2>
          {error && (
            <>
              <p className="error" role="alert">
                {error}
              </p>
              <button type="button" onClick={() => (world ? setPhotoAttempt : setAttempt)((n) => n + 1)}>
                Reintentar
              </button>
            </>
          )}
          {status && (
            <p className="muted" role="status">
              {status}
            </p>
          )}
          {hasPhoto && (
            <TreesPanel
              trees={trees}
              error={treesError}
              shown={showTrees}
              onShow={setShowTrees}
              onRetry={() => setTreesAttempt((n) => n + 1)}
            />
          )}
          <button type="button" className="primary" onClick={onClose}>
            Volver al mapa
          </button>
        </div>
      )}
      {active && visible && world && (
        <>
          <button
            type="button"
            className="compass"
            aria-label="Poner el norte arriba"
            title="Poner el norte arriba"
            onClick={() => camera?.north()}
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
          <p className="scene-source">Relieve y foto: {world.terrain.attribution}</p>
        </>
      )}
    </section>
  );
}
