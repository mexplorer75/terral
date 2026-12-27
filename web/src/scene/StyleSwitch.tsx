import { useCallback, useState } from "react";

export type Style = "foto" | "dibujo";
const KEY = "terral.estilo";
const STYLES: [Style, string][] = [
  ["foto", "Foto"],
  ["dibujo", "Dibujo"],
];

/** Cómo se pinta el 3D. Se recuerda en este navegador. */
export function useStyle() {
  const [style, setStyle] = useState<Style>(() => {
    try {
      return localStorage.getItem(KEY) === "dibujo" ? "dibujo" : "foto";
    } catch {
      return "foto"; // con el almacenamiento bloqueado solo se pierde el recuerdo
    }
  });
  const choose = useCallback((next: Style) => {
    setStyle(next);
    try {
      localStorage.setItem(KEY, next);
    } catch {}
  }, []);
  return [style, choose] as const;
}

export function StyleSwitch({ style, onStyle }: { style: Style; onStyle: (s: Style) => void }) {
  return (
    <fieldset className="bases style">
      <legend className="sr-only">Estilo</legend>
      {STYLES.map(([id, label]) => (
        <label key={id}>
          <input type="radio" name="estilo" checked={style === id} onChange={() => onStyle(id)} />
          <span>{label}</span>
        </label>
      ))}
    </fieldset>
  );
}
