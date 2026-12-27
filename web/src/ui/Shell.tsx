import type { Map as MapLibre } from "maplibre-gl";
import { useCallback, useEffect, useRef, useState } from "react";
import { BRAND, DEMO } from "../brand";
import { flyToBox, isFramed } from "../map/camera";
import { DraftLayer } from "../map/DraftLayer";
import { MapView } from "../map/MapView";
import { ParcelLayer } from "../map/ParcelLayer";
import { PlacePin } from "../map/PlacePin";
import type { BaseLayer } from "../map/style";
import { createParcel, deleteParcel, listParcels, type Parcel, updateParcel } from "../parcels/api";
import {
  addPoint,
  commit,
  type Draft,
  formatArea,
  redo,
  type Shape,
  startDraft,
  toRing,
  undo,
} from "../parcels/draft";
import { cadastreOutline, type Outline, type Place, type Position, parcelName } from "../places/api";
import { SearchBox } from "../places/SearchBox";
import { SceneView } from "../scene/SceneView";
import { Coordinates } from "./Coordinates";
import { Guide } from "./Guide";
import { DetailPanel, DrawPanel, ListPanel } from "./panels";

const BASES: [BaseLayer, string][] = [
  ["foto", "Foto aérea"],
  ["mapa", "Mapa"],
];

const HASH = /^#parcela=(\d+)(&vista=3d)?$/;
const idFromUrl = () => Number(HASH.exec(location.hash)?.[1]) || null;

function outlineNotice({ official_area_m2, partial }: Outline) {
  const warning = partial
    ? "Tiene huecos o varios trozos: aquí solo está el borde del mayor."
    : "Compáralo con la foto: puede no coincidir con el terreno.";
  return `Contorno del Catastro (${formatArea(official_area_m2)} en su ficha). ${warning}`;
}

function boxOf({ boundary }: Pick<Parcel, "boundary">): [number, number, number, number] {
  const lons = boundary.coordinates[0].map((p) => p[0]);
  const lats = boundary.coordinates[0].map((p) => p[1]);
  return [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)];
}

const showParcel = (map: MapLibre, parcel: Pick<Parcel, "boundary">) => flyToBox(map, boxOf(parcel));

export function Shell() {
  const [map, setMap] = useState<MapLibre | null>(null);
  const [base, setBase] = useState<BaseLayer>("foto");
  const [parcels, setParcels] = useState<Parcel[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(idFromUrl);
  const [in3d, setIn3d] = useState(() => Boolean(HASH.exec(location.hash)?.[2]));
  // La escena 3D de esta parcela sigue cargada al volver al mapa, para no perder la cámara.
  const [kept3d, setKept3d] = useState(in3d);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [preview, setPreview] = useState<Shape | null>(null);

  const [place, setPlace] = useState<Position | null>(null);
  // Parcela del Catastro cuyo contorno se está pidiendo.
  const [importing, setImporting] = useState<Place | null>(null);
  const [newName, setNewName] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const crosshair = useRef<HTMLDivElement>(null);

  const selected = parcels?.find((p) => p.id === selectedId) ?? null;
  const shape = preview ?? draft?.shape;
  const dirty = Boolean(draft?.past.length);
  const drawing = draft !== null;

  const load = useCallback(() => {
    setLoadError(null);
    listParcels().then(setParcels, (e: Error) => setLoadError(e.message));
  }, []);
  useEffect(load, [load]);

  useEffect(() => {
    for (const id of ["foto", "mapa"]) {
      map?.setLayoutProperty(id, "visibility", id === base ? "visible" : "none");
    }
  }, [map, base]);

  useEffect(() => {
    history.replaceState(
      null,
      "",
      selectedId ? `#parcela=${selectedId}${in3d ? "&vista=3d" : ""}` : location.pathname,
    );
  }, [selectedId, in3d]);

  // Al elegir una parcela, el mapa va a ella. Guardar cambios de contorno no lo mueve.
  useEffect(() => {
    if (map && selected && !drawing) showParcel(map, selected);
  }, [map, selected?.id]);

  const finish = useCallback(() => {
    setDraft(null);
    setPreview(null);
    setNotice(null);
    setNewName("");
  }, []);

  // Abrir otra cosa abandona el contorno que se estuviera pidiendo.
  const open = useCallback((id: number | null) => {
    setImporting(null);
    setNotice(null);
    setIn3d(false);
    setKept3d(false);
    setSelectedId(id);
  }, []);

  const found = (at: Position | null, what?: Place) => {
    setPlace(at);
    setImporting(null);
    if (!what?.cadastre) return;
    if (draft && (selected || draft.shape.points.length || dirty || draft.future.length)) {
      setNotice("Guarda o descarta este dibujo y vuelve a buscar para traer el contorno del Catastro.");
      return;
    }
    finish();
    open(null);
    setImporting(what);
  };

  useEffect(() => {
    if (!map || !importing?.cadastre) return;
    const ctl = new AbortController();
    setNotice("Trayendo el contorno del Catastro…");
    cadastreOutline(importing.cadastre, ctl.signal).then(
      (outline) => {
        if (ctl.signal.aborted) return;
        setNewName(parcelName(importing));
        setDraft(startDraft(outline.boundary.coordinates[0]));
        setNotice(outlineNotice(outline));
        setPlace(null);
        setImporting(null);
        showParcel(map, outline);
      },
      (e: Error) => {
        if (ctl.signal.aborted) return;
        setNotice(e.message);
        setImporting(null);
      },
    );
    return () => ctl.abort();
  }, [map, importing]);

  const change = useCallback((s: Shape) => {
    setPreview(null);
    setDraft((d) => d && commit(d, s));
  }, []);

  useEffect(() => {
    if (!drawing) return;
    const keys = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.target instanceof HTMLInputElement) return;
      const key = e.key.toLowerCase();
      const step = key === "y" || (key === "z" && e.shiftKey) ? redo : key === "z" ? undo : null;
      if (!step) return;
      e.preventDefault();
      setDraft((d) => d && step(d));
    };
    addEventListener("keydown", keys);
    return () => removeEventListener("keydown", keys);
  }, [drawing]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, [dirty]);

  const save = async (name: string) => {
    if (!draft) return;
    const boundary: Parcel["boundary"] = { type: "Polygon", coordinates: [toRing(draft.shape.points)] };
    const saved = selected
      ? await updateParcel(selected.id, dirty ? { name, boundary } : { name })
      : await createParcel({ name, boundary });
    setParcels((all) =>
      selected ? (all ?? []).map((p) => (p.id === saved.id ? saved : p)) : [...(all ?? []), saved],
    );
    setSelectedId(saved.id);
    finish();
  };

  const remove = async () => {
    if (!selected) return;
    await deleteParcel(selected.id);
    setParcels((all) => all?.filter((p) => p.id !== selected.id) ?? null);
    setSelectedId(null);
  };

  // La mira no siempre está en el centro del mapa: en el móvil sube para que no la tape el panel.
  const addAtCrosshair = () => {
    const at = crosshair.current?.getBoundingClientRect();
    if (!map || !draft || !at) return;
    const p = map.unproject([at.x + at.width / 2, at.y + at.height / 2]);
    change(addPoint(draft.shape, [p.lng, p.lat]));
  };

  const exploring = in3d && selected !== null && !drawing;

  let panel = (
    <ListPanel
      parcels={parcels}
      error={loadError}
      notice={notice}
      onRetry={load}
      onOpen={open}
      onNew={() => {
        open(null);
        setDraft(startDraft());
      }}
    />
  );
  if (draft && shape) {
    panel = (
      <DrawPanel
        isNew={!selected}
        initialName={selected?.name ?? newName}
        notice={notice}
        draft={draft}
        shape={shape}
        onUndo={() => setDraft(undo(draft))}
        onRedo={() => setDraft(redo(draft))}
        onAddCrosshair={addAtCrosshair}
        onClose={() => change({ ...draft.shape, closed: true })}
        onCancel={finish}
        onSave={save}
      />
    );
  } else if (selected) {
    panel = (
      <DetailPanel
        key={selected.id}
        parcel={selected}
        onBack={() => open(null)}
        onOpen3d={() => {
          // Se despega desde el mapa: la parcela tiene que estar a la vista.
          if (map && !isFramed(map, boxOf(selected))) showParcel(map, selected);
          setKept3d(true);
          setIn3d(true);
        }}
        onEdit={() => setDraft(startDraft(selected.boundary.coordinates[0]))}
        onDelete={remove}
      />
    );
  }

  return (
    <main className="shell">
      <MapView onReady={setMap} inert={exploring} />
      {map && (
        <>
          <ParcelLayer
            map={map}
            parcels={(parcels ?? []).filter((p) => !(drawing && p.id === selectedId))}
            selectedId={selectedId}
            onSelect={drawing ? null : open}
          />
          {shape && <DraftLayer map={map} shape={shape} onPreview={setPreview} onCommit={change} />}
          {place && <PlacePin map={map} place={place} />}
          {!exploring && <Coordinates map={map} />}
        </>
      )}
      {drawing && !shape?.closed && <div ref={crosshair} className="crosshair" aria-hidden="true" />}
      <header className="brand">
        <img src="/marca.svg" alt="" width="40" height="40" />
        <h1>{BRAND}</h1>
        <Guide in3d={exploring} />
      </header>
      {selected && !drawing && kept3d && (
        <SceneView
          key={selected.id}
          parcel={selected}
          map={map}
          active={in3d}
          onClose={() => setIn3d(false)}
        />
      )}
      {!exploring && (
        <>
          {!DEMO && <SearchBox onFound={found} />}
          <fieldset className="bases">
            <legend className="sr-only">Fondo del mapa</legend>
            {BASES.map(([id, label]) => (
              <label key={id}>
                <input type="radio" name="base" checked={base === id} onChange={() => setBase(id)} />
                <span>{label}</span>
              </label>
            ))}
          </fieldset>
          {panel}
        </>
      )}
    </main>
  );
}
