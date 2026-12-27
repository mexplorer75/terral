# Fase 1: de una parcela en el mapa a su terreno en 3D

**Terminada cuando** alguien busca un lugar, dibuja una parcela real, la guarda, la ve en 3D con su relieve y su
ortofoto, recarga la página y todo sigue ahí.

Ya está hecho: marco local, cliente del IGN, mapa con foto aérea y mapa base, e identidad visual inicial.

| Paso | Qué se construye | Se acepta cuando |
|---|---|---|
| 1. Parcelas | Tablas y API para crear, leer, editar y borrar; superficie y medidas geodésicas en el servidor | Un contorno que se cruza se rechaza; la superficie coincide con `pyproj.Geod` |
| 2. Dibujo | Poner, mover, insertar y quitar vértices; deshacer; medidas en vivo; ratón, táctil y teclado | Al guardar y recargar, los vértices no se mueven más de 1 cm |
| 3. Búsqueda | Municipio, dirección o coordenadas con CartoCiudad | «Motril» lleva a Motril. `candidates` devuelve 0,0: la posición sale de `find` |
| 4. Relieve | Teselas en el marco local, caché en disco, bordes sin grietas | Los vértices coinciden con el MDT; un fallo del IGN da un error claro |
| 5. Ortofoto | Textura por tesela en la misma caja que el relieve | Un cruce de caminos cae en el mismo punto en mapa y 3D, con menos de 1 m de error |
| 6. Escena | Malla, corte por el contorno con faldón, luz, cielo, sombras y cámara libre | Se rota, acerca y aleja sin atravesar el suelo |
| 7. Mapa y 3D | Cambio de vista con transición, sin recargar la escena | Ida y vuelta conserva parcela y cámara |
| 8. Cierre | Errores, carga progresiva, móvil y prueba de extremo a extremo | Se cumple la definición de arriba en tres parcelas: llana, en ladera y en Canarias |

Orden: 1 → 2 → 4 → 5 → 6 → 7. La búsqueda puede hacerse en cualquier momento después del paso 2.

## Objetivos de rendimiento

Son metas por medir, no resultados:

- 60 fps en un portátil con gráfica integrada, con una parcela de 5 ha.
- Terreno visible en menos de 5 s la primera vez y en menos de 1 s con caché.
- Parcelas de hasta 1 km de lado.

## API prevista

| Ruta | Uso |
|---|---|
| `POST /api/parcels`, `GET`, `PATCH`, `DELETE /api/parcels/{id}` | Parcelas; fija el origen local al crear |
| `GET /api/parcels/{id}/terrain` | Origen, niveles, fuentes y lista de teselas |
| `GET /api/parcels/{id}/terrain/{nivel}/{x}/{z}` | Alturas `float32` |
| `GET /api/parcels/{id}/ortho/{nivel}/{x}/{z}` | Imagen de la misma tesela |

Quedan fuera de esta fase árboles, sensores, avatares, invernaderos y cuentas de usuario.
