import { useThree } from "@react-three/fiber";
import { type RefObject, useEffect, useMemo } from "react";
import type { Group } from "three";
import { Line2 } from "three/addons/lines/Line2.js";
import { LineGeometry } from "three/addons/lines/LineGeometry.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import type { SceneXZ } from "../geo/frame";
import { drape } from "../scene/geometry";
import type { HeightField } from "../scene/heightField";
import { HIGHLIGHT } from "../trees/TreeEditor";
import type { Item } from "./api";
import { build, discard } from "./build";
import { type Kit, makeKit } from "./kit";

interface Props {
  items: Item[];
  field: HeightField;
  /** Grupo con todo, para saber qué se toca. */
  group: RefObject<Group | null>;
  /** Trazo del elemento que se dibuja o se cambia. */
  trace: SceneXZ[];
}

/** Caminos, balsas, casetas y vallas sobre el terreno. */
export function Farm({ items, field, group, trace }: Props) {
  const kit = useMemo(makeKit, []);
  useEffect(() => () => kit.dispose(), [kit]);
  return (
    <>
      <group ref={group}>
        {items.map((i) => (
          <Built key={i.id} item={i} field={field} kit={kit} />
        ))}
      </group>
      {trace.length > 1 && <Trace points={trace} field={field} />}
    </>
  );
}

function Built({ item, field, kit }: { item: Item; field: HeightField; kit: Kit }) {
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);
  // Cada elemento se rehace solo cuando cambia él.
  const object = useMemo(() => build(item, field, kit), [item, field, kit]);
  useEffect(() => {
    const redraw = () => {
      gl.shadowMap.needsUpdate = true;
      invalidate();
    };
    redraw();
    return () => {
      discard(object);
      redraw();
    };
  }, [object, gl, invalidate]);
  return <primitive object={object} />;
}

function Trace({ points, field }: { points: SceneXZ[]; field: HeightField }) {
  const invalidate = useThree((s) => s.invalidate);
  const line = useMemo(() => {
    const at = drape(field, points, 0.2);
    if (at.length < 6) return null;
    const geometry = new LineGeometry();
    geometry.setPositions(at);
    const l = new Line2(geometry, new LineMaterial({ color: HIGHLIGHT, linewidth: 3, depthTest: false }));
    l.renderOrder = 3;
    return l;
  }, [points, field]);
  useEffect(() => {
    invalidate();
    return () => {
      line?.geometry.dispose();
      line?.material.dispose();
      invalidate();
    };
  }, [line, invalidate]);
  return line && <primitive object={line} />;
}
