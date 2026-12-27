# Demo pública

Versión para que cualquiera la pruebe sin instalar nada. **No tiene servidor**: es una web estática con tres fincas de ejemplo.

- Lo que cambia cada visitante se guarda en su navegador (`localStorage`). No se envía a ningún sitio, y nadie puede tocar lo de otro.
- «Empezar de nuevo» borra esos cambios y nada más.
- No conoce las parcelas de ninguna instalación: solo lleva lo que hay en `web/src/demo/data`.

## Qué no incluye

Buscar lugares, dibujar parcelas, cambiar su contorno y borrarlas: harían falta el relieve, la foto y los árboles de otro sitio, y eso
lo prepara el servidor. Los sensores se pueden colocar, pero no reciben lecturas ni tienen clave.

## Cómo está hecha

`npm run build:demo` compila la misma interfaz en modo `demo`. Todas las llamadas a la API pasan por `web/src/api.ts`, que en ese modo
las desvía a `web/src/demo/server.ts`. La versión normal no lleva ni ese código ni las fincas.

```bash
cd web && npm run e2e:demo
```

Lo prueba en un navegador, en escritorio y en tamaño móvil, y falla si algo llama a `/api`.

## Publicarla en Vercel

1. En Vercel, «Add New… → Project», e importar el repositorio de GitHub.
2. En **Root Directory**, elegir `web`. Es lo único que hay que cambiar: lo demás está en `web/vercel.json`.
3. «Deploy». Cada subida a `main` la vuelve a publicar.

No hacen falta variables de entorno. **No publiques el servidor** (`backend`): no tiene usuarios ni contraseñas.

## Cambiar las fincas de ejemplo

Con el servidor en marcha, `scripts/exportar_demo.py` copia las parcelas que se le digan. Lo que se exporta queda público: no uses
fincas de nadie sin su permiso. Si cambia el formato de lo guardado, sube el número de `web/src/demo/storage.ts`.
