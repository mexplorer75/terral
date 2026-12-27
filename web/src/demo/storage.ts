/** Los cambios de la demo, en este navegador. El número sube si cambia el formato: lo viejo deja de leerse. */
const PREFIX = "terral.demo.1.";

/** Una lista guardada. Si no hay o no se puede leer, `null`: vale el ejemplo. */
export function read<T>(key: string): T[] | null {
  try {
    const value = JSON.parse(localStorage.getItem(PREFIX + key) ?? "null");
    return Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

/** `false` si el navegador no deja guardar. */
export function write(key: string, value: unknown[]): boolean {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

/** Borra los cambios de la demo, y solo eso. */
export function restart() {
  for (const key of Object.keys(localStorage)) if (key.startsWith(PREFIX)) localStorage.removeItem(key);
}
