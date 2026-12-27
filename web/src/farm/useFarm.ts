import { useCallback, useEffect, useMemo, useState } from "react";
import type { SceneXZ } from "../geo/frame";
import { useSavedList } from "../useSavedList";
import { getFarm, type Item, type Kind, saveFarm } from "./api";
import { type Draft, fromDraft, LEAST, movePoint, pointsOf, valid } from "./items";

const PREVIEW = "borrador";
/** Se cierra tocando su primer punto. */
export const closes = (kind: Kind) => kind === "balsa" || kind === "valla";

/** Elementos de la finca, que se guardan solos, y lo que se está dibujando o cambiando. */
export function useFarm(parcelId: number, ring: SceneXZ[], active: boolean) {
  const source = useMemo(
    () => ({
      load: async (signal: AbortSignal) => ({
        items: (await getFarm(parcelId, signal)).items,
        extra: true as const,
      }),
      store: (items: Item[]) => saveFarm(parcelId, items),
    }),
    [parcelId],
  );
  const { extra, edits: items, edit, ...list } = useSavedList<Item, true>(source, true);
  const loaded = extra !== null;

  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const selected = items.find((i) => i.id === chosen) ?? null;

  const close = useCallback(() => {
    setOpen(false);
    setDraft(null);
    setChosen(null);
  }, []);
  useEffect(() => {
    if (!active || !loaded) close();
  }, [active, loaded, close]);

  const add = (d: Draft) => {
    const item = fromDraft(d, items);
    if (!item) return;
    edit((all) => [...all, item]);
    setDraft(null);
    setChosen(item.id);
  };

  // El borrador se enseña ya como quedará.
  const shown = useMemo(() => {
    const preview = draft && draft.kind !== "caseta" ? fromDraft(draft, items, PREVIEW) : null;
    return preview ? [...items, preview] : items;
  }, [draft, items]);
  const points = useMemo(() => draft?.points ?? (selected ? pointsOf(selected) : []), [draft, selected]);
  const loop = draft
    ? draft.closed || draft.kind === "balsa"
    : selected?.kind === "balsa" || (selected?.kind === "valla" && selected.closed);
  const trace = useMemo(
    () => (loop && points.length > 2 ? [...points, points[0] as SceneXZ] : points),
    [loop, points],
  );

  return {
    ...list,
    loaded,
    items,
    shown,
    edit,
    open,
    draft,
    selected,
    /** Puntos que se pueden arrastrar. */
    points,
    trace,
    /** Si lo dibujado ya vale. */
    ready: draft !== null && fromDraft(draft, items, PREVIEW) !== null,
    crossed: draft !== null && draft.points.length >= LEAST[draft.kind] && !fromDraft(draft, items, PREVIEW),
    show: () => setOpen(true),
    close,
    draw: (kind: Kind) => {
      setChosen(null);
      setDraft({ kind, points: [], closed: false });
    },
    cancel: () => setDraft(null),
    choose: setChosen,
    finish: () => draft && add(draft),
    dropPoint: () => setDraft((d) => d && { ...d, points: d.points.slice(0, -1) }),
    /** Valla por toda la linde de la parcela. */
    followRing: () => add({ kind: "valla", points: ring.slice(0, -1), closed: true }),
    tap: (at: SceneXZ) => {
      if (!draft) return;
      const next = { ...draft, points: [...draft.points, at] };
      if (draft.kind === "caseta") add(next);
      else setDraft(next);
    },
    /** Tocar el primer punto cierra una valla o acaba una balsa. */
    tapPoint: (at: number) => {
      if (at !== 0 || !draft || draft.points.length < 3 || !closes(draft.kind)) return;
      add({ ...draft, closed: true });
    },
    move: (at: number, p: SceneXZ, gesture: string) => {
      if (draft) setDraft({ ...draft, points: draft.points.with(at, p) });
      else if (selected) {
        const next = movePoint(selected, at, p);
        if (valid(next)) edit((all) => all.map((i) => (i.id === next.id ? next : i)), gesture);
      }
    },
    change: (to: Partial<Item>, gesture?: string) => {
      if (selected)
        edit((all) => all.map((i) => (i.id === selected.id ? ({ ...i, ...to } as Item) : i)), gesture);
    },
    remove: () => {
      edit((all) => all.filter((i) => i.id !== chosen));
      setChosen(null);
    },
  };
}

export type FarmState = ReturnType<typeof useFarm>;
