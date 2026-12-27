/** Llama a la API y convierte cualquier fallo en un `Error` con un texto que se puede enseñar. */
export async function request<T>(url: string, init: RequestInit = {}): Promise<T> {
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
  return (r.status === 204 ? undefined : await r.json()) as T;
}
