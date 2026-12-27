import { type ReactNode, useRef } from "react";
import { DEMO } from "../brand";
import "./guide.css";

interface Topic {
  title: string;
  body: ReactNode;
  /** Lo que cambia en la demo. `null`: allí no está. */
  demo?: ReactNode;
}

const shown = (topics: Topic[]) =>
  DEMO ? topics.filter((t) => t.demo !== null).map((t) => ({ ...t, body: t.demo ?? t.body })) : topics;

const MAP: Topic[] = [
  {
    title: "Buscar un sitio",
    demo: null,
    body: (
      <p>
        Escribe un pueblo, un camino o una referencia catastral. Con una referencia trae el contorno del
        Catastro ya dibujado: compáralo con la foto antes de guardarlo.
      </p>
    ),
  },
  {
    title: "Dibujar una parcela",
    demo: null,
    body: (
      <ul>
        <li>Pulsa «Dibujar parcela» y toca cada esquina. Se cierra tocando la primera.</li>
        <li>«Esquina en la mira» pone una esquina en el centro marcado del mapa.</li>
        <li>Arrastra las esquinas para ajustar, ponle nombre y guarda.</li>
      </ul>
    ),
  },
  {
    title: DEMO ? "Ver una parcela" : "Ver, editar o borrar una parcela",
    demo: <p>Al elegirla salen su superficie, su relieve y «Ver en 3D».</p>,
    body: (
      <p>
        Al elegirla salen su superficie, su relieve y «Ver en 3D». «Borrar» quita también todo lo que tenga
        puesto y no se puede deshacer.
      </p>
    ),
  },
  {
    title: "Foto aérea o Mapa",
    body: <p>Cambia el fondo del mapa. Tus parcelas no cambian.</p>,
  },
];

const SCENE: Topic[] = [
  {
    title: "Moverse por el 3D",
    body: (
      <ul>
        <li>Con ratón: arrastra para girar, con el botón derecho te mueves y la rueda acerca.</li>
        <li>Con teclado: W A S D para moverte, Q y E para girar.</li>
        <li>Con el dedo: uno gira, dos mueven y acercan.</li>
        <li>La brújula pone el norte arriba.</li>
      </ul>
    ),
  },
  {
    title: "Foto o Dibujo",
    body: <p>Cambia cómo se ve la finca: como en la foto aérea o como un cómic. Nada se mueve de sitio.</p>,
  },
  {
    title: "Árboles",
    body: (
      <>
        <p>Se buscan en la foto aérea, así que puede faltar o sobrar alguno. En «Corregir árboles»:</p>
        <ul>
          <li>«Elegir»: toca uno para moverlo, cambiar su tamaño o quitarlo.</li>
          <li>«Añadir»: toca el suelo donde falta uno.</li>
          <li>«Zona»: arrastra un recuadro para elegir varios a la vez.</li>
        </ul>
      </>
    ),
  },
  {
    title: "Sensores",
    demo: (
      <p>
        «Añadir sensor»: toca dónde está, elige qué mide y ponle nombre. En la demo no hay aparatos
        conectados, así que pone «Sin lecturas»: aquí no se inventan datos.
      </p>
    ),
    body: (
      <p>
        «Añadir sensor»: toca dónde está, elige qué mide y ponle nombre. Te da una clave para que tu aparato
        envíe sus lecturas. Hasta que envíe alguna pone «Sin lecturas»: aquí no se inventan datos.
      </p>
    ),
  },
  {
    title: "Finca: caminos, balsas, casetas y vallas",
    body: (
      <ul>
        <li>Camino: toca el suelo de punta a punta y pulsa «Terminar».</li>
        <li>Balsa: toca el borde y acaba en el primer punto.</li>
        <li>Caseta: un toque en su centro.</li>
        <li>Valla: toca por donde va, o «Seguir toda la linde».</li>
        <li>Para cambiar algo, tócalo o búscalo en la lista. Todo se puede deshacer y se guarda solo.</li>
      </ul>
    ),
  },
  {
    title: "Finca: bancales",
    body: (
      <>
        <Slope />
        <ul>
          <li>Dibuja una línea por el borde del bancal, a lo ancho de la cuesta. Con dos puntos basta.</li>
          <li>En la línea sale el muro, y el terreno queda llano por arriba y por abajo.</li>
          <li>Con varias líneas, entre cada dos queda un bancal.</li>
          <li>El alto del muro sale solo. Si no te convence, cámbialo.</li>
          <li>Donde cruza un camino se queda la cuesta, como rampa.</li>
          <li>En terreno llano no sale muro: no hay nada que separar.</li>
        </ul>
      </>
    ),
  },
  {
    title: "Caminar",
    body: (
      <ul>
        <li>Con teclado: W A S D para andar, Mayús para correr y V para ver con sus ojos.</li>
        <li>En el móvil: la palanca anda, y llevada hasta el borde corre.</li>
        <li>Arrastra para mirar. Se sale con Esc o con el botón.</li>
      </ul>
    ),
  },
  {
    title: "Volar",
    body: (
      <ul>
        <li>Como caminar, pero desde el aire. Espacio sube y C baja; en el móvil, los botones de flecha.</li>
        <li>No choca: pasa por encima de todo.</li>
        <li>Con «Persona» y «Pájaro» cambias de uno a otro sin salir.</li>
      </ul>
    ),
  },
];

/** Corte de una ladera con dos líneas: lo de antes, a rayas, y cómo queda. */
function Slope() {
  return (
    <svg viewBox="0 0 320 128" role="img" aria-label="Corte de una cuesta: en cada línea hay un muro">
      <path className="soil" d="M0 122V112H54L58 108H100V74H200V40H246L262 34 320 14V122Z" />
      <path className="before" d="M0 128 320 14" />
      <path className="wall" d="M100 108V74M200 74V40" />
      <text x="106" y="98">
        muro
      </text>
      <text x="128" y="68">
        bancal
      </text>
      <circle cx="100" cy="74" r="5" />
      <circle cx="200" cy="40" r="5" />
      <text x="150" y="30">
        tu línea
      </text>
    </svg>
  );
}

/** Botón que explica para qué sirve cada cosa y cómo se usa. */
export function Guide({ in3d }: { in3d: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const parts: [string, Topic[]][] = [
    ["En el mapa", shown(MAP)],
    ["En 3D", shown(SCENE)],
  ];
  return (
    <>
      <button
        type="button"
        className="guide-open"
        aria-label="Cómo funciona"
        title="Cómo funciona"
        onClick={() => dialog.current?.showModal()}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="10" />
          <path d="M12 11v6M12 7v.01" />
        </svg>
      </button>
      {/* Las teclas de la escena (andar, salir, borrar) no deben hacer nada mientras se lee. */}
      <dialog
        ref={dialog}
        className="guide"
        aria-labelledby="guia"
        onKeyDown={(e) => e.stopPropagation()}
        onClick={(e) => e.target === dialog.current && dialog.current?.close()}
      >
        <div className="guide-page">
          <header>
            <h2 id="guia">Cómo funciona</h2>
            <button type="button" onClick={() => dialog.current?.close()}>
              Cerrar
            </button>
          </header>
          {(in3d ? parts.toReversed() : parts).map(([name, topics]) => (
            <section key={name}>
              <h3>{name}</h3>
              {topics.map(({ title, body }) => (
                <details key={title} name="guia">
                  <summary>{title}</summary>
                  <div>{body}</div>
                </details>
              ))}
            </section>
          ))}
        </div>
      </dialog>
    </>
  );
}
