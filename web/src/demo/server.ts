import type { Kind, Sensor } from "../sensors/api";
import { read, write } from "./storage";

/**
 * Hace de servidor en la demo: lee las fincas de ejemplo de `data/` y guarda los cambios en este navegador.
 * No sale nada hacia fuera, así que nadie puede tocar lo de otro.
 */
const FILES = import.meta.glob<string>("./data/*", { query: "?url", import: "default", eager: true });

const file = async (name: string, signal?: AbortSignal | null) => {
  const url = FILES[`./data/${name}`];
  const r = url ? await fetch(url, { signal: signal ?? null }) : null;
  if (!r?.ok) throw new Error(`Falta ${name}`);
  return r;
};

const fail = (status: number, detail: string) => Response.json({ detail }, { status });
const done = () => new Response(null, { status: 204 });

const save = (key: string, value: unknown[]) =>
  write(key, value) ? done() : fail(507, "Este navegador no deja guardar los cambios.");

const NOT_HERE = "Eso no se puede hacer en la demo.";
type Stored = Sensor & { parcel: number };

async function sensors(method: string, parcel: number | null, id: number | null, body: Partial<Sensor>) {
  const all = read<Stored>("sensors") ?? [];
  if (method === "GET") return Response.json(all.filter((s) => s.parcel === parcel));
  if (method === "POST" && parcel !== null) {
    const kinds: Kind[] = await (await file("sensor-kinds.json")).json();
    const kind = kinds.find((k) => k.kind === body.kind);
    if (!kind) return fail(422, NOT_HERE);
    const next = Math.max(0, ...all.map((s) => s.id)) + 1;
    const sensor = { ...body, ...kind, id: next, parcel, last: null } as Stored;
    const saved = save("sensors", [...all, sensor]);
    // Sin clave: aquí no hay a dónde enviar lecturas.
    return saved.ok ? Response.json({ sensor, key: "" }) : saved;
  }
  const at = all.findIndex((s) => s.id === id);
  const old = all[at];
  if (!old) return fail(404, "Ese sensor ya no existe.");
  if (method === "DELETE") return save("sensors", all.toSpliced(at, 1));
  if (method !== "PUT") return fail(405, NOT_HERE);
  const sensor = { ...old, ...body };
  const saved = save("sensors", all.with(at, sensor));
  return saved.ok ? Response.json(sensor) : saved;
}

/** Responde como lo haría la API a las llamadas que hace la interfaz. */
export async function answer(url: string, init: RequestInit = {}): Promise<Response> {
  const method = init.method ?? "GET";
  const body = typeof init.body === "string" ? JSON.parse(init.body) : {};
  const [root, id = "", part = "", extra] = url.replace("/api/", "").split("/");
  const n = Number(id);

  if (root === "sensor-kinds") return file("sensor-kinds.json", init.signal);
  if (root === "sensors") return part ? fail(405, NOT_HERE) : sensors(method, null, n, body);
  if (root !== "parcels") return fail(404, NOT_HERE);
  if (!id) {
    if (method !== "GET") return fail(405, NOT_HERE);
    const names = Object.keys(FILES).filter((f) => f.endsWith("-parcel.json"));
    const all = names.sort().map(async (f) => (await file(f.replace("./data/", ""), init.signal)).json());
    return Response.json(await Promise.all(all));
  }
  if (part === "sensors") return sensors(method, n, null, body);
  if (method === "PUT" && part === "farm") return save(`farm.${n}`, body.items);
  if (method === "PUT" && part === "trees") return save(`trees.${n}`, body.edits);
  if (method !== "GET") return fail(405, NOT_HERE);
  if (part === "terrain") return file(`${n}-${extra ? "heights.bin" : "terrain.json"}`, init.signal);
  if (part === "ortho") return file(`${n}-ortho.jpg`, init.signal);
  if (part === "farm") {
    const items = read(`farm.${n}`);
    return items ? Response.json({ items }) : file(`${n}-farm.json`, init.signal);
  }
  if (part === "trees") {
    const { trees } = await (await file(`${n}-trees.json`, init.signal)).json();
    return Response.json({ trees, edits: read(`trees.${n}`) ?? [] });
  }
  return fail(404, NOT_HERE);
}
