# Terral

Gemelo digital agrícola en 3D que se puede recorrer. «Terral» es un nombre provisional.

**Estado:** fase 0 terminada. La aplicación arranca y muestra cartografía real del IGN. Todavía no se dibujan
parcelas ni se genera el terreno en 3D: eso es la [fase 1](docs/01-plan-fase-1.md).

## Arrancar

Hace falta [uv](https://docs.astral.sh/uv/) y Node.js 24 o posterior.

```bash
cd backend && uv run uvicorn terral.app:app --reload --port 8100
```

En otra terminal:

```bash
cd web && npm install && npm run dev
```

Abre <http://localhost:5180>.

## Comprobar

```bash
cd backend && uv run ruff check . && uv run pytest
```

```bash
cd web && npm run check && npm test && npm run build
```

`uv run pytest -m "not red"` salta las pruebas que consultan al IGN.

## Dónde está cada cosa

| Carpeta | Contenido |
|---|---|
| `backend/src/terral/geo` | Coordenadas |
| `backend/src/terral/ign` | Relieve, vegetación y ortofoto |
| `web/src/map`, `web/src/ui` | Mapa e interfaz |
| `contracts` | Casos que servidor y navegador deben cumplir por igual |
| `docs` | [Informe de auditoría](docs/00-informe-auditoria.md), [plan](docs/01-plan-fase-1.md) y [decisiones](docs/decisiones/001-coordenadas.md) |

## Licencia

[GPL-3.0](LICENSE). Datos y recursos de terceros en [CREDITOS.md](CREDITOS.md).
