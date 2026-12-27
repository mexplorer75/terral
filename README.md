# Terral

**Tu finca en 3D, con su relieve y su foto aérea reales, para recorrerla a pie o a vuelo de pájaro desde el navegador.**

![Recorrido completo: dibujar una parcela en el mapa, verla en 3D con sus árboles, trazar un camino, poner una balsa, una caseta y un bancal, y recorrerla a pie y volando](docs/img/recorrido.gif)

Dibuja una parcela sobre el mapa, o tráela con su referencia catastral, y Terral levanta su terreno con los datos abiertos del
Instituto Geográfico Nacional. Encima colocas lo que hay de verdad: árboles, caminos, balsas, casetas, vallas, bancales y sensores.

| Foto | Dibujo |
|---|---|
| ![La finca con su foto aérea](docs/img/foto.jpg) | ![La misma finca como un dibujo](docs/img/dibujo.jpg) |
| **A pie, entre muros de bancal** | **Bancales marcados con líneas** |
| ![Una persona con sombrero camina ante dos muros de piedra](docs/img/caminar.jpg) | ![Bancales de piedra en la ladera](docs/img/bancales.jpg) |

<sub>Relieve y foto: CC BY 4.0 scne.es. Las parcelas son de ejemplo, no lindes reales, y los caminos, la balsa, las casetas y los
bancales se han puesto a mano para enseñar la aplicación. En el
vídeo se han cortado las esperas.</sub>

## Qué se puede hacer

- **Buscar** un pueblo, un camino o una referencia catastral, y traer el contorno del Catastro.
- **Dibujar parcelas** sobre la foto aérea, con su superficie, su perímetro y su pendiente.
- **Verlas en 3D**, como foto o como dibujo, pasando del mapa a la escena sin cortes.
- **Árboles** buscados en la foto aérea, que se corrigen a mano: quitar, añadir, mover y cambiar de tamaño.
- **Bancales:** trazas una línea en la cuesta y ahí sale el muro, con el terreno llano a cada lado.
- **Caminos, balsas, casetas y vallas** apoyados en el terreno.
- **Sensores** con su clave, listos para recibir lecturas de aparatos reales.
- **Caminar o volar** por la finca, con teclado o con el dedo.

El botón «i», junto al nombre, explica cada función dentro de la aplicación.

## Ponerlo en marcha

Hace falta [uv](https://docs.astral.sh/uv/), Node.js 24 o posterior y conexión a internet. No hacen falta claves ni cuentas.

Con el repositorio descargado, arranca el servidor:

```bash
cd backend && uv run uvicorn terral.app:app --port 8100
```

Y en otra terminal, la web:

```bash
cd web && npm install && npm run dev
```

Abre <http://localhost:5180>.

Las parcelas se guardan en `data/terral.db`, fuera de git. Para tener otra copia a la vez, cambia los puertos y usa
`TERRAL_DATA_DIR` (la carpeta de datos) en el servidor y `TERRAL_API` (su dirección) en la web.

## Qué no hace, y qué es estimado

- **No tiene usuarios ni contraseñas.** Está pensado para usarse en tu ordenador: no lo dejes abierto en internet.
  Para enseñarlo está la [demo](docs/07-demo.md), que no tiene servidor.
- **Los árboles se buscan con un filtro de imagen, no con inteligencia artificial**, y falla: puede faltar o sobrar alguno.
- **El relieve tiene un punto cada 5 metros.** No distingue muros; por eso los bancales se marcan a mano y su alto es una estimación.
- **No inventa lecturas.** Un sensor sin aparato conectado pone «Sin lecturas».
- Solo funciona en España. El Catastro que consulta no incluye el País Vasco ni Navarra; allí, el contorno se dibuja a mano.
- «Terral» es un nombre provisional.

**Por hacer:** un gato como tercer avatar e invernaderos en los que se pueda entrar.

## Cómo está hecho

Servidor en Python con FastAPI y SQLite. Web en React y TypeScript, con MapLibre para el mapa y Three.js para el 3D.

Las pruebas:

```bash
cd backend && uv run ruff check . && uv run pytest
```

```bash
cd web && npm run check && npm test && npm run build
```

`uv run pytest -m "not red"` salta las que consultan al IGN y al Catastro. `npm run e2e` hace el recorrido completo en un
navegador, en escritorio y en tamaño móvil, con el Chrome instalado; `npm run e2e:real` lo hace con los servicios de verdad.

### Dónde está cada cosa

| Carpeta | Contenido |
|---|---|
| `backend/src/terral/geo` | Coordenadas |
| `backend/src/terral/ign` | Relieve, vegetación y ortofoto |
| `backend/src/terral/parcels`, `web/src/parcels` | Parcelas: contorno, medidas y API |
| `backend/src/terral/terrain.py`, `web/src/terrain` | Relieve de cada parcela con alturas del IGN |
| `web/src/scene` | Vista 3D: terreno, luz, cielo y cámara |
| `backend/src/terral/ortho.py` | Foto aérea de cada parcela, ajustada a su relieve |
| `backend/src/terral/trees.py`, `web/src/trees` | Árboles: búsqueda en la foto, altura, modelo 3D y correcciones a mano |
| `backend/src/terral/sensors`, `web/src/sensors` | Sensores: colocación, clave de cada aparato y entrada de lecturas |
| `backend/src/terral/farm`, `web/src/farm` | Caminos, balsas, casetas, vallas y bancales, dibujados a mano |
| `web/src/avatar` | La persona y el pájaro, cómo se mueven, los choques y la cámara que los sigue |
| `backend/src/terral/cadastre.py` | Contorno de una parcela desde el Catastro |
| `backend/src/terral/places.py`, `web/src/places` | Buscador de lugares |
| `web/src/map`, `web/src/ui` | Mapa e interfaz. La guía del botón «i» está en `Guide.tsx`: si cambia una función, hay que cambiarla también ahí |
| `web/src/demo` | Demo pública: hace de servidor en el navegador, con tres fincas de ejemplo |
| `contracts` | Casos que servidor y navegador deben cumplir por igual |
| `docs` | [Plan](docs/01-plan-fase-1.md), [árboles](docs/02-arboles.md), [sensores](docs/03-sensores.md), [finca](docs/04-finca.md), [paseo](docs/05-paseo.md), [dibujo](docs/06-dibujo.md), [demo](docs/07-demo.md) y [decisiones](docs/decisiones/001-coordenadas.md) |

## Créditos y licencia

Terral nació de estudiar [Demeter](https://github.com/MarioHernandezDev/demeter), un proyecto en equipo, y toma de él los tipos y los
límites de los sensores. El detalle, junto con los datos y recursos de terceros, está en [CREDITOS.md](CREDITOS.md).

Licencia [GPL-3.0](LICENSE).
