# Terral

Gemelo digital agrícola en 3D que se puede recorrer. «Terral» es un nombre provisional.

**Estado:** se pueden buscar lugares y dibujar, guardar, editar y borrar parcelas sobre cartografía real del
IGN, y verlas en 3D con su relieve, su foto aérea y los árboles que se ven en ella. La
[fase 1](docs/01-plan-fase-1.md) está cerrada; de la fase 2 están hechos los [árboles](docs/02-arboles.md),
que se pueden corregir a mano, los [sensores](docs/03-sensores.md), listos para recibir lecturas reales, y los
[elementos de la finca](docs/04-finca.md): caminos, balsas, casetas, vallas y bancales. De la fase 3, se puede
[recorrer a pie o volando](docs/05-paseo.md). La vista 3D se puede ver como foto o como [dibujo](docs/06-dibujo.md). El botón «i», junto al nombre, explica cada
función dentro de la aplicación (`web/src/ui/Guide.tsx`): si una cambia, hay que cambiarla también ahí.

Las parcelas se guardan en `data/terral.db`, fuera de git. `TERRAL_DATA_DIR` cambia la carpeta.

## Arrancar

Hace falta [uv](https://docs.astral.sh/uv/) y Node.js 24 o posterior.

```bash
cd backend && uv run uvicorn terral.app:app --reload --port 8100
```

En otra terminal:

```bash
cd web && npm install && npm run dev
```

Abre <http://localhost:5180>. Para tener otra copia a la vez, con otros datos, cambia los puertos y usa `TERRAL_DATA_DIR` en la API y
`TERRAL_API` (su dirección) en la web.

## Comprobar

```bash
cd backend && uv run ruff check . && uv run pytest
```

```bash
cd web && npm run check && npm test && npm run build
```

El recorrido completo en un navegador, en escritorio y en tamaño móvil. Usa el Chrome instalado:

```bash
cd web && npm run e2e
```

`npm run e2e:real` hace lo mismo con el IGN y el Catastro de verdad y tres parcelas.

`uv run pytest -m "not red"` salta las pruebas que consultan al IGN.

## Dónde está cada cosa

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
| `web/src/map`, `web/src/ui` | Mapa e interfaz |
| `contracts` | Casos que servidor y navegador deben cumplir por igual |
| `docs` | [Informe de auditoría](docs/00-informe-auditoria.md), [plan](docs/01-plan-fase-1.md), [árboles](docs/02-arboles.md), [sensores](docs/03-sensores.md), [finca](docs/04-finca.md), [paseo](docs/05-paseo.md), [dibujo](docs/06-dibujo.md) y [decisiones](docs/decisiones/001-coordenadas.md) |

## Licencia

[GPL-3.0](LICENSE). Datos y recursos de terceros en [CREDITOS.md](CREDITOS.md).
