import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { type Place, type Position, positionOf, searchPlaces } from "./api";

const PAUSE_MS = 250;
const MIN_LETTERS = 2;

/** Buscador con sugerencias (patrón «combobox»). `onFound(null)` cuando se vacía. */
export function SearchBox({ onFound }: { onFound: (at: Position | null, place?: Place) => void }) {
  const [text, setText] = useState("");
  // Lo que se busca; al elegir un resultado el texto cambia, pero no se vuelve a buscar.
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Place[] | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [active, setActive] = useState(-1);
  const [open, setOpen] = useState(false);
  const enterPressed = useRef(false);
  const locating = useRef<AbortController>(null);
  const input = useRef<HTMLInputElement>(null);

  const choose = async (place: Place) => {
    locating.current?.abort();
    const ctl = new AbortController();
    locating.current = ctl;
    setText(place.label);
    setQuery("");
    setResults(null);
    setMessage(null);
    setActive(-1);
    try {
      const position = await positionOf(place, ctl.signal);
      if (ctl.signal.aborted) return;
      setOpen(false);
      onFound(position, place);
    } catch (e) {
      if (ctl.signal.aborted) return;
      setMessage((e as Error).message);
      setOpen(true);
    }
  };
  const latestChoose = useRef(choose);
  latestChoose.current = choose;

  useEffect(() => {
    const q = query.trim();
    if (q.length < MIN_LETTERS) return;
    const ctl = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const found = await searchPlaces(q, ctl.signal);
        if (ctl.signal.aborted) return;
        setResults(found);
        setMessage(found.length ? null : "No hay resultados. Prueba con el pueblo o con unas coordenadas.");
        if (enterPressed.current && found[0]) latestChoose.current(found[0]);
      } catch (e) {
        if (ctl.signal.aborted) return;
        setResults(null);
        setMessage((e as Error).message);
      }
      enterPressed.current = false;
    }, PAUSE_MS);
    return () => {
      clearTimeout(timer);
      ctl.abort();
    };
  }, [query]);

  const type = (value: string) => {
    locating.current?.abort();
    enterPressed.current = false;
    setText(value);
    setQuery(value);
    setResults(null);
    setMessage(null);
    setActive(-1);
    setOpen(true);
    if (!value) onFound(null);
  };

  const keys = (e: KeyboardEvent) => {
    const n = results?.length ?? 0;
    if (e.key === "Escape") {
      if (open) setOpen(false);
      else type("");
    } else if (e.key === "Enter") {
      const place = results?.[Math.max(active, 0)];
      if (place && open) choose(place);
      else if (query && !message) enterPressed.current = true; // aún buscando: se elige al llegar
    } else if (n && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      setOpen(true);
      setActive((i) => (e.key === "ArrowDown" ? (i + 1) % n : (Math.max(i, 0) - 1 + n) % n));
    } else return;
    e.preventDefault();
  };

  const showList = open && Boolean(results?.length);

  return (
    <search className="search">
      <div className="search-field">
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <circle cx="8.5" cy="8.5" r="5.5" />
          <path d="m13 13 4.5 4.5" />
        </svg>
        <input
          ref={input}
          type="text"
          role="combobox"
          aria-label="Buscar un lugar"
          aria-expanded={showList}
          aria-controls="lugares"
          aria-autocomplete="list"
          aria-activedescendant={showList && active >= 0 ? `lugar-${active}` : undefined}
          placeholder="Pueblo, camino o ref. catastral"
          autoComplete="off"
          spellCheck={false}
          maxLength={120}
          value={text}
          onChange={(e) => type(e.target.value)}
          onKeyDown={keys}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
        />
        {text && (
          <button
            type="button"
            aria-label="Vaciar la búsqueda"
            onClick={() => {
              type("");
              input.current?.focus();
            }}
          >
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <path d="m5 5 10 10M15 5 5 15" />
            </svg>
          </button>
        )}
      </div>
      {showList && (
        <div id="lugares" role="listbox" aria-label="Lugares" className="places">
          {results?.map((p, i) => (
            // El foco se queda en el campo: las opciones se recorren con las flechas desde ahí.
            // biome-ignore lint/a11y/useKeyWithClickEvents: el teclado lo atiende el campo
            // biome-ignore lint/a11y/useFocusableInteractive: patrón combobox con aria-activedescendant
            <div
              key={`${p.type}-${p.id}-${p.label}`}
              id={`lugar-${i}`}
              role="option"
              aria-selected={i === active}
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => choose(p)}
            >
              <span>{p.label}</span>
              <span className="muted">{p.detail}</span>
            </div>
          ))}
        </div>
      )}
      {open && message && (
        <p className="places-message" role="status">
          {message}
        </p>
      )}
    </search>
  );
}
