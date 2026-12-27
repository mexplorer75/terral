# Fase 1: de una parcela en el mapa a su terreno en 3D

**Terminada cuando** alguien busca un lugar, dibuja una parcela real, la guarda, la ve en 3D con su relieve y su
ortofoto, recarga la página y todo sigue ahí.

Ya está hecho: marco local, cliente del IGN, mapa con foto aérea y mapa base, identidad visual inicial y los
**pasos 1 a 5** (guardar, dibujar, buscar, relieve y ortofoto). Siguiente en la lista: el paso 6, la escena.

| Paso | Qué se construye | Se acepta cuando |
|---|---|---|
| 1. Parcelas ✓ | Tablas y API para crear, leer, editar y borrar; superficie y medidas geodésicas en el servidor | Un contorno que se cruza se rechaza; la superficie coincide con `pyproj.Geod` |
| 2. Dibujo ✓ | Poner, mover, insertar y quitar vértices; deshacer; medidas en vivo; ratón, táctil y teclado | Al guardar y recargar, los vértices no se mueven más de 1 cm |
| 3. Búsqueda ✓ | Pueblo, vía, dirección o código postal con CartoCiudad; referencia catastral con el Catastro; coordenadas | «Motril» lleva a Motril. `candidates` devuelve 0,0: la posición sale de `find` |
| 4. Relieve ✓ | El servidor remuestrea el MDT a una rejilla del marco local, con caché en disco | Los vértices coinciden con el MDT interpolado; un fallo del IGN da un error claro |
| 5. Ortofoto ✓ | Foto remuestreada al mismo marco local que el relieve, corrigiendo el giro de UTM | Un cruce de caminos cae en el mismo punto en mapa y 3D, con menos de 1 m de error, en Motril y en Menorca |
| 6. Escena | Malla, corte por el contorno con faldón, luz, cielo, sombras y cámara libre | Se rota, acerca y aleja sin atravesar el suelo |
| 7. Mapa y 3D | Cambio de vista con transición, sin recargar la escena | Ida y vuelta conserva parcela y cámara |
| 8. Cierre | Errores, carga progresiva, móvil y prueba de extremo a extremo | Se cumple la definición de arriba en tres parcelas: llana, en ladera y en Canarias |

Orden: 1 → 2 → 4 → 5 → 6 → 7. La búsqueda puede hacerse en cualquier momento después del paso 2.

## Notas de los pasos 1 y 2

- El servidor decide si un contorno vale: un solo polígono sin cruces, en España, de 50 m² o más y hasta 1 km de lado. El navegador repite las reglas para avisar antes.
- El origen de la escena se fija al crear la parcela y no se mueve al editarla.
- No hay cuentas ni permisos: quien llegue a la API puede leer y borrar todo. No publicar el servidor así.
- Las tablas se crean solas al arrancar. En cuanto cambie una tabla con datos hará falta un sistema de migraciones.
- Pendiente: en iPhone no hay gesto para quitar una esquina (en el resto, clic derecho, pulsación larga o Supr).

## Notas del paso 3

- CartoCiudad no ordena bien: para «Calle Nueva 5, Motril» pone antes un pueblo de Álava. El servidor pone delante lo que contiene todo lo escrito.
- CartoCiudad no encuentra referencias catastrales. Se consultan al Catastro, tanto rústicas como urbanas, con los 14 primeros caracteres.
- Lo que se escribe en el buscador se envía a esos servicios públicos, salvo las coordenadas.
- El Catastro no cubre el País Vasco ni Navarra, que tienen el suyo.
- Al elegir una referencia, el contorno del Catastro (WFS INSPIRE, `cadastre.py`) entra como dibujo nuevo, sin guardar. Si ya hay un dibujo empezado no se toca.
- El contorno se pide en grados (EPSG:4258). En UTM 30 se desvía fuera de su huso: 1,4 m en Tenerife.
- Rigen los límites de cualquier parcela (1000 m de lado, 500 vértices). De una parcela con huecos o varios trozos solo entra el borde del mayor, y se avisa.
- La referencia catastral no se guarda con la parcela.

## Notas del paso 4

- Una sola rejilla por parcela en vez de las teselas y niveles previstos: con 1 km de lado como máximo y 50 m de margen son menos de 200 000 puntos (unos 800 kB), y no hay bordes que casar.
- Paso de 2,5 m. El dato del IGN es de 5 m; el paso menor no añade detalle, solo evita perderlo al girar la malla: error medio de 1 a 2 cm, frente a 3-7 cm con paso de 5 m. En roturas bruscas de pendiente puede llegar a 1 m (Tenerife).
- Donde el IGN no tiene dato queda `NaN`, y no se dan altitud ni pendiente si falta algo dentro del contorno. En el mar el IGN devuelve 0.
- Se guarda en `data/terrain/`. Cambia de clave con el contorno; al editar o borrar se elimina el anterior.
- La pendiente es la media del terreno de 5 m: no recoge muros ni escalones de bancal.

## Notas del paso 5

- Una sola imagen por parcela, a 25 cm por píxel. Cubre justo la rejilla del relieve, así que la textura va de 0 a 1 de lado a lado. Con más de 1024 m de lado (margen incluido) baja a unos 27 cm para no pasar de 4096 px, el máximo que admite casi cualquier gráfica.
- Comparada con la misma foto pedida en la proyección del mapa web: 0 píxeles de desplazamiento en tres puntos de Motril, tres de Menorca y tres de Tenerife. La medida distingue hasta 25 cm. Dice que coincide con el mapa, no cuánto se equivoca la foto original.
- Medido: 0,7 s y 770 kB en una parcela de 3,5 ha; 4,4 s, 4,8 MB y unos 350 MB de memoria en el servidor en la más grande. En la gráfica, la mayor ocupa unos 90 MB: vigilarlo en móviles.
- Se descarga al pedirla, no al abrir la ficha, y se guarda en `data/ortho/` hasta que cambie el contorno. Si el IGN renueva la foto, no se entera: hay que borrar esa carpeta.

## Objetivos de rendimiento

Son metas por medir, no resultados:

- 60 fps en un portátil con gráfica integrada, con una parcela de 5 ha.
- Terreno visible en menos de 5 s la primera vez y en menos de 1 s con caché.
- Parcelas de hasta 1 km de lado.

## API prevista

| Ruta | Uso |
|---|---|
| `POST /api/parcels`, `GET`, `PATCH`, `DELETE /api/parcels/{id}` | Parcelas; fija el origen local al crear |
| `GET /api/parcels/{id}/terrain` ✓ | Rejilla, clave, fuente y resumen (altitud y pendiente) |
| `GET /api/parcels/{id}/terrain/{clave}` ✓ | Alturas `float32` |
| `GET /api/parcels/{id}/ortho/{clave}` ✓ | Ortofoto JPEG que cubre justo la rejilla del relieve |

Quedan fuera de esta fase árboles, sensores, avatares, invernaderos y cuentas de usuario.
