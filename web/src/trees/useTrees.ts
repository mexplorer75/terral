import { useMemo } from "react";
import type { SceneXZ } from "../geo/frame";
import { useSavedList } from "../useSavedList";
import { type Edit, getTrees, saveEdits } from "./api";
import { detected, merge, type SceneTree } from "./edits";

/** Árboles de la parcela con las correcciones aplicadas. Se buscan en la foto: `ready` avisa de que ya está. */
export function useTrees(parcelId: number, ring: SceneXZ[], ready: boolean) {
  const source = useMemo(
    () => ({
      load: async (signal: AbortSignal) => {
        const { trees, edits } = await getTrees(parcelId, signal);
        return { items: edits, extra: detected(trees) };
      },
      store: (edits: Edit[]) => saveEdits(parcelId, edits),
    }),
    [parcelId],
  );
  const { extra: found, ...list } = useSavedList<Edit, SceneTree[]>(source, ready);
  const { edits } = list;
  return { ...list, trees: useMemo(() => found && merge(found, edits, ring), [found, edits, ring]) };
}

export type TreesState = ReturnType<typeof useTrees>;
