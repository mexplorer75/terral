import { Canvas, useThree } from "@react-three/fiber";
import type { Map as MapLibre } from "maplibre-gl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Group, Raycaster, Texture } from "three";
import { placeOf } from "../avatar/obstacles";
import { useWalk } from "../avatar/useWalk";
import { Walker } from "../avatar/Walker";
import { Lift, Stick, WalkPanel } from "../avatar/WalkPanel";
import { Farm } from "../farm/Farm";
import { FarmPanel } from "../farm/FarmPanel";
import { Handles } from "../farm/Handles";
import { occupied } from "../farm/items";
import { reliefKey, terraceAt, withRelief } from "../farm/relief";
import { useFarm } from "../farm/useFarm";
import { localFrame, type SceneXZ } from "../geo/frame";
import type { Parcel } from "../parcels/api";
import { readingOf, stateOf } from "../sensors/format";
import { SensorPanel, type View } from "../sensors/SensorPanel";
import { type Post, Sensors } from "../sensors/Sensors";
import { useSensors } from "../sensors/useSensors";
import { getHeights, getPhoto, getTerrain, type Terrain } from "../terrain/api";
import { EditPanel } from "../trees/EditPanel";
import { change, inside, newTree, remove, type SceneTree } from "../trees/edits";
import { type Tool, TreeEditor } from "../trees/TreeEditor";
import { Trees } from "../trees/Trees";
import { TreesPanel } from "../trees/TreesPanel";
import { useTrees } from "../trees/useTrees";
import { type CameraApi, CameraRig, NEAR } from "./CameraRig";
import { Ground } from "./Ground";
import { type GroundAt, GroundTap } from "./GroundTap";
import { HeightField } from "./heightField";
import { Ink } from "./Ink";
import { Pins } from "./Pins";
import { photoTexture } from "./photo";
import { poseOfMap } from "./pose";
import { Sky } from "./Sky";
import { StyleSwitch, useStyle } from "./StyleSwitch";
import { type Sketch, sketchOf } from "./sketch";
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

/** El valor cuando deja de cambiar: rehacer el terreno en cada paso de un arrastre iría a tirones. */
function useSettled<T>(value: T, ms: number) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

const NONE: ReadonlySet<string> = new Set();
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
  const [blob, setBlob] = useState<Blob | null>(null);
  const [style, setStyle] = useStyle();
  const [sketch, setSketch] = useState<Sketch | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const needle = useRef<SVGSVGElement>(null);
  const [camera, setCamera] = useState<CameraApi | null>(null);
  const [photoAttempt, setPhotoAttempt] = useState(0);
  const [waited, setWaited] = useState(false);
  const [visible, setVisible] = useState(false);
  const root = useRef<HTMLElement>(null);
  const [showTrees, setShowTrees] = useState(true);
  const [editing, setEditing] = useState(false);
  const [tool, setTool] = useState<Tool>("elegir");
  const [chosen, setChosen] = useState<ReadonlySet<string>>(NONE);
  const [size, setSize] = useState<SceneTree | null>(null); // el último cambiado: el siguiente se añade igual
  const [outside, setOutside] = useState(false); // se ha tocado fuera de la linde al añadir
  const band = useRef<HTMLDivElement>(null);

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
      .then((image) => {
        if (!signal.aborted) setBlob(image);
        return photoTexture(image, world.terrain, ring, 4096);
      })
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
      setBlob(null);
      setWaited(false);
    };
  }, [parcel, ring, world, photoAttempt]);

  // El dibujo sale de la foto. Hasta que está hecho se sigue viendo ella, para cambiar todo a la vez.
  useEffect(() => {
    if (style !== "dibujo" || !blob || !world) return;
    let gone = false;
    let made: Sketch | null = null;
    // Se deja pintar el aviso antes de ponerse a dibujar.
    const timer = setTimeout(() => {
      sketchOf(blob, world.terrain, ring).then(
        (s) => {
          if (gone) return s.texture.dispose();
          made = s;
          setSketch(s);
        },
        () => {
          if (!gone) setStyle("foto");
        },
      );
    }, 60);
    return () => {
      gone = true;
      clearTimeout(timer);
      made?.texture.dispose();
      setSketch(null);
    };
  }, [style, blob, world, ring, setStyle]);
  const drawn = style === "dibujo" && (sketch !== null || (!blob && error !== null));

  const hasPhoto = photo !== null;
  const farm = useFarm(parcel.id, ring, active);
  const relief = useSettled(
    useMemo(() => reliefKey(farm.shown), [farm.shown]),
    150,
  );
  const field = useMemo(() => world && withRelief(world.field, relief), [world, relief]);
  const found = useTrees(parcel.id, ring, hasPhoto);
  const { edit } = found;
  // Donde hay algo construido no hay árbol, aunque la foto lo parezca. Al quitarlo, vuelve.
  const trees = useMemo(() => {
    const taken = occupied(farm.items);
    return found.trees?.filter((t) => !taken(t.x, t.z)) ?? null;
  }, [found.trees, farm.items]);
  const forest = { ...found, trees };
  const selected = useMemo(() => trees?.filter((t) => chosen.has(t.id)) ?? [], [trees, chosen]);

  const deselect = useCallback(() => setChosen(NONE), []);
  const finish = useCallback(() => {
    setEditing(false);
    setTool("elegir");
    setChosen(NONE);
  }, []);
  // Si se sale o el terreno se vuelve a cargar, se acaba de corregir.
  useEffect(() => {
    if (!active || !trees) finish();
  }, [active, trees, finish]);

  const add = (x: number, z: number) => {
    if (!trees) return;
    const within = inside(ring, x, z);
    setOutside(!within);
    if (!within) return setChosen(NONE);
    const tree = newTree(trees, x, z, size);
    edit((all) => change(all, tree, {}));
    setChosen(new Set([tree.id]));
  };
  const removeChosen = useCallback(() => {
    edit((all) => remove(all, selected));
    setChosen(NONE);
  }, [edit, selected]);

  const network = useSensors(parcel.id, active);
  const [view, setView] = useState<View | null>(null); // qué se enseña de los sensores, o nada
  const [spot, setSpot] = useState<SceneXZ | null>(null);
  const [offRing, setOffRing] = useState(false);
  const [newKind, setNewKind] = useState("");
  const tags = useRef<HTMLDivElement>(null);
  const placing = view?.at === "nuevo" || view?.at === "editar";
  const show = useCallback((next: View | null) => {
    setView(next);
    setSpot(null);
    setOffRing(false);
  }, []);
  const closeSensors = useCallback(() => show(null), [show]);
  // La clave recién creada no se pierde por salir al mapa; lo demás se cierra.
  useEffect(() => {
    if (!active) setView((v) => (v?.at === "clave" ? v : null));
  }, [active]);

  const { sensors, kinds, now } = network;
  const moving = view?.at === "editar" ? view.id : null;
  const kind = newKind || kinds[0]?.kind || "";
  const posts = useMemo(() => {
    const all: Post[] = (sensors ?? []).map((s) => {
      const [x, z] = (s.id === moving && spot) || [s.x, s.z];
      return { id: String(s.id), kind: s.kind, x, z };
    });
    if (spot && view?.at === "nuevo") all.push({ id: "nuevo", kind, x: spot[0], z: spot[1] });
    return all;
  }, [sensors, moving, spot, view?.at, kind]);

  const walk = useWalk(camera, active);
  const meter = useRef<HTMLParagraphElement>(null);
  const place = useMemo(
    () => (walk.on && field ? placeOf(field, (showTrees && hasPhoto && trees) || [], farm.items) : null),
    [walk.on, field, showTrees, hasPhoto, trees, farm.items],
  );

  const built = useRef<Group>(null);
  const groundAt = useRef<GroundAt>(null);
  const grips = useMemo(
    () =>
      farm.points.map(([x, z], i) => ({
        id: `punto-${i}`,
        x,
        y: field?.heightAt(...field.clamp(x, z)) || (field?.lowest ?? 0),
        z,
      })),
    [farm.points, field],
  );
  const tapFarm = (at: SceneXZ | null, ray: Raycaster) => {
    if (farm.draft) return at && farm.tap(at);
    // Lo más cercano que toca la línea, si no hay una loma delante.
    const [hit] = built.current ? ray.intersectObject(built.current, true) : [];
    const wall = field?.hit({ from: ray.ray.origin, way: ray.ray.direction }) ?? Infinity;
    if (hit && hit.distance < wall + 1) farm.choose(hit.object.parent?.userData.item ?? null);
    else {
      // De lejos una línea se ve fina: se perdona más.
      const slack = Math.max(
        2.5,
        0.04 *
          Math.hypot(
            ray.ray.origin.y - (field?.lowest ?? 0),
            ray.ray.origin.x - (at?.[0] ?? 0),
            ray.ray.origin.z - (at?.[1] ?? 0),
          ),
      );
      farm.choose((at && terraceAt(farm.items, at, slack)?.id) ?? null);
    }
  };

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
        : style === "dibujo" && !drawn
          ? "Dibujando la finca…"
          : null;

  return (
    <section
      ref={root}
      data-tool={editing ? tool : placing || farm.draft ? "colocar" : undefined}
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
        {field && (
          <>
            <Content field={field} ring={ring} photo={photo} sketch={sketch} />
            {drawn && <Ink />}
            {trees && showTrees && hasPhoto && (
              <Trees trees={trees} chosen={chosen} field={field} drawn={drawn} />
            )}
            {trees && showTrees && editing && visible && (
              <TreeEditor
                trees={trees}
                field={field}
                tool={tool}
                selected={selected}
                band={band}
                onSelect={(all) => {
                  setOutside(false);
                  setChosen(new Set(all.map((t) => t.id)));
                }}
                onAdd={add}
                onMove={(t, x, z, gesture) => {
                  if (inside(ring, x, z)) edit((all) => change(all, t, { x, z }), gesture);
                }}
              />
            )}
            {visible && <Sensors posts={posts} field={field} layer={tags} />}
            {visible && <Farm items={farm.shown} field={field} group={built} trace={farm.trace} />}
            {visible && farm.open && (
              <>
                <Pins pins={grips} field={field} layer={tags} />
                <GroundTap field={field} onTap={tapFarm} groundAt={groundAt} />
              </>
            )}
            {visible && placing && (
              <GroundTap
                field={field}
                onTap={(at) => {
                  if (!at) return;
                  const within = inside(ring, ...at);
                  setOffRing(!within);
                  if (within) setSpot(at);
                }}
              />
            )}
            {place && camera && (
              <Walker
                place={place}
                ring={ring}
                camera={camera}
                who={walk.who}
                meter={meter}
                first={walk.first}
                stick={walk.stick}
                wake={walk.wake}
                onReady={walk.onReady}
                onView={walk.onView}
                onLeave={walk.leave}
              />
            )}
            <CameraRig field={field} ring={ring} needle={needle} onReady={setCamera} />
          </>
        )}
      </Canvas>
      <div ref={band} className="band" hidden />
      {active && visible && world && farm.open && (
        <div ref={tags} className="tags">
          <Handles farm={farm} groundAt={groundAt} />
        </div>
      )}
      {active && farm.open && <FarmPanel farm={farm} />}
      {active && visible && world && !editing && !farm.open && (
        <div ref={tags} className="tags">
          {sensors?.map((s) => (
            <button
              key={s.id}
              type="button"
              data-post={s.id}
              data-state={stateOf(s, now)}
              className="tag"
              aria-pressed={view !== null && "id" in view && view.id === s.id}
              // Con un alta o una clave a medias, un toque de más no la cierra.
              disabled={placing || view?.at === "clave" || walk.on}
              onClick={() => show({ at: "ficha", id: s.id })}
            >
              <span>
                {s.name}
                <b>{readingOf(s)}</b>
              </span>
            </button>
          ))}
          {view?.at === "nuevo" && spot && (
            <div className="tag" data-post="nuevo">
              <span>
                <b>Aquí</b>
              </span>
            </div>
          )}
        </div>
      )}
      {active && view && !editing && (
        <SensorPanel
          parcelId={parcel.id}
          state={network}
          view={view}
          onView={show}
          spot={spot}
          outside={offRing}
          onKind={setNewKind}
          onDone={closeSensors}
        />
      )}
      {active && editing && (
        <EditPanel
          state={forest}
          selected={selected}
          tool={tool}
          outside={outside}
          shown={showTrees}
          onShow={(shown) => {
            setShowTrees(shown);
            if (!shown) deselect();
          }}
          onTool={(t) => {
            setTool(t);
            setOutside(false);
            setShowTrees(true);
            deselect();
          }}
          onResize={(t, to, gesture) => {
            edit((all) => change(all, t, to), gesture);
            setSize({ ...t, ...to });
          }}
          onRemove={removeChosen}
          onDeselect={deselect}
          onDone={finish}
        />
      )}
      {active && walk.state !== "no" && (
        <>
          <WalkPanel
            state={walk.state}
            who={walk.who}
            onWho={walk.change}
            meter={meter}
            first={walk.first}
            onView={walk.onView}
            onLeave={walk.leave}
          />
          {walk.state === "listo" && <Stick orders={walk.stick} onMove={walk.onMove} />}
          {walk.state === "listo" && walk.who === "pajaro" && (
            <Lift orders={walk.stick} onMove={walk.onMove} />
          )}
        </>
      )}
      {active && !editing && !view && !farm.open && !walk.on && (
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
              state={forest}
              shown={showTrees}
              onShow={setShowTrees}
              onEdit={() => {
                setShowTrees(true);
                setEditing(true);
              }}
            />
          )}
          {world && farm.error && (
            <>
              <p className="error" role="alert">
                No se ha podido cargar lo dibujado en la finca. {farm.error}
              </p>
              <button type="button" onClick={farm.retry}>
                Cargar la finca otra vez
              </button>
            </>
          )}
          {world && (
            <div className="row pair">
              <button
                type="button"
                onClick={() => {
                  setNewKind("");
                  show({ at: "lista" });
                }}
              >
                {sensors?.length ? `Sensores (${sensors.length})` : "Sensores"}
              </button>
              {farm.loaded && (
                <button type="button" onClick={farm.show}>
                  {farm.items.length ? `Finca (${farm.items.length})` : "Finca"}
                </button>
              )}
            </div>
          )}
          <div className="row pair leave">
            {world && camera && visible && (
              <>
                <button type="button" onClick={() => walk.start("persona")}>
                  Caminar
                </button>
                <button type="button" onClick={() => walk.start("pajaro")}>
                  Volar
                </button>
              </>
            )}
            <button type="button" className="primary" onClick={onClose}>
              Volver al mapa
            </button>
          </div>
        </div>
      )}
      {active && visible && world && (
        <>
          <StyleSwitch style={style} onStyle={setStyle} />
          <button
            type="button"
            className="compass"
            aria-label="Poner el norte arriba"
            title="Poner el norte arriba"
            disabled={walk.on}
            onClick={() => camera?.north()}
          >
            <svg ref={needle} viewBox="0 0 40 40" aria-hidden="true">
              <path className="to-north" d="M20 5 26 20H14Z" />
              <path className="to-south" d="M20 35 14 20h12Z" />
            </svg>
          </button>
          {walk.on && walk.who === "pajaro" ? (
            <p className="scene-help">
              <span className="with-mouse">
                W A S D para volar y Mayús para ir deprisa. Espacio sube y C baja. Arrastra o usa Q E para
                mirar, V cambia la vista y Esc sale.
              </span>
              <span className="with-touch">
                La palanca vuela, y hasta el borde va deprisa. Arrastra para mirar.
              </span>
            </p>
          ) : walk.on ? (
            <p className="scene-help">
              <span className="with-mouse">
                W A S D para andar y Mayús para correr. Arrastra o usa Q E para mirar, V cambia la vista y Esc
                sale.
              </span>
              <span className="with-touch">
                La palanca anda, y hasta el borde corre. Arrastra para mirar.
              </span>
            </p>
          ) : (
            <p className="scene-help">
              <span className="with-mouse">
                Arrastra para girar, con el botón derecho para moverte y usa la rueda para acercarte. También
                W A S D, y Q E para girar.
              </span>
              <span className="with-touch">Un dedo gira. Dos dedos mueven y acercan.</span>
            </p>
          )}
          <p className="scene-source">Relieve y foto: {world.terrain.attribution}</p>
        </>
      )}
    </section>
  );
}
