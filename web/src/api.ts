/** Llama a la API y convierte cualquier fallo en un `Error` con un texto que se puede enseñar. */
export async function send(url: string, init: RequestInit = {}): Promise<Response> {
  let r: Response;
  try {
    r = await fetch(url, init);
  } catch (e) {
    if (init.signal?.aborted) throw e;
    throw new Error("No hay conexión con el servidor. Vuelve a intentarlo.");
  }
  if (!r.ok) {
    const detail = await r.json().then(
      (j) => j.detail,
      () => null,
    );
    throw new Error(typeof detail === "string" ? detail : "El servidor no ha podido completar la operación.");
  }
  return r;
}

/** Como `send`, para las respuestas en JSON. */
export async function request<T>(url: string, init: RequestInit = {}): Promise<T> {
  const r = await send(url, init);
  return (r.status === 204 ? undefined : await r.json()) as T;
}
