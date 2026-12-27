# Fase 1: de una parcela en el mapa a su terreno en 3D

**Terminada cuando** alguien busca un lugar, dibuja una parcela real, la guarda, la ve en 3D con su relieve y su
ortofoto, recarga la página y todo sigue ahí.

**Cerrada el 27 de diciembre de 2026**, con los ocho pasos hechos. Lo que queda sin comprobar está en las notas del paso 8.

| Paso | Qué se construye | Se acepta cuando |
|---|---|---|
| 1. Parcelas ✓ | Tablas y API para crear, leer, editar y borrar; superficie y medidas geodésicas en el servidor | Un contorno que se cruza se rechaza; la superficie coincide con `pyproj.Geod` |
| 2. Dibujo ✓ | Poner, mover, insertar y quitar vértices; deshacer; medidas en vivo; ratón, táctil y teclado | Al guardar y recargar, los vértices no se mueven más de 1 cm |
| 3. Búsqueda ✓ | Pueblo, vía, dirección o código postal con CartoCiudad; referencia catastral con el Catastro; coordenadas | «Motril» lleva a Motril. `candidates` devuelve 0,0: la posición sale de `find` |
| 4. Relieve ✓ | El servidor remuestrea el MDT a una rejilla del marco local, con caché en disco | Los vértices coinciden con el MDT interpolado; un fallo del IGN da un error claro |
| 5. Ortofoto ✓ | Foto remuestreada al mismo marco local que el relieve, corrigiendo el giro de UTM | Un cruce de caminos cae en el mismo punto en mapa y 3D, con menos de 1 m de error, en Motril y en Menorca |
| 6. Escena ✓ | Malla con 50 m de alrededor atenuados, bloque de tierra, luz, cielo, sombras y cámara libre | Se rota, acerca y aleja sin atravesar el suelo |
| 7. Mapa y 3D ✓ | Cambio de vista con transición, sin recargar la escena | Ida y vuelta conserva parcela y cámara |
| 8. Cierre ✓ | Errores, carga progresiva, móvil y prueba de extremo a extremo | Se cumple la definición de arriba en tres parcelas: llana, en ladera y en Canarias |

Orden: 1 → 2 → 4 → 5 → 6 → 7. La búsqueda puede hacerse en cualquier momento después del paso 2.

## Notas de los pasos 1 y 2

- El servidor decide si un contorno vale: un solo polígono sin cruces, en España, de 50 m² o más y hasta 1 km de lado. El navegador repite las reglas para avisar antes.
- El origen de la escena se fija al crear la parcela y no se mueve al editarla.
- No hay cuentas ni permisos: quien llegue a la API puede leer y borrar todo. No publicar el servidor así.
- Las tablas se crean solas al arrancar. En cuanto cambie una tabla con datos hará falta un sistema de migraciones.
- Una esquina se quita con clic derecho, con Supr o manteniéndola pulsada con el dedo.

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

## Notas del paso 6

- No se recorta por la linde, como decía el plan: se ven también los 50 m de alrededor, atenuados. La parcela se entiende en su sitio y habrá suelo al recorrerla.
- `HeightField.heightAt` interpola sobre los mismos triángulos que se dibujan; una prueba lo compara con un rayo contra la malla. Lo usarán árboles, sensores y avatares. La `y` de la escena es la altitud real.
- La cámara se mantiene a 2 m o más sobre el suelo. Fuera del terreno cuenta el borde más próximo.
- Solo se dibuja cuando algo cambia, y las sombras se calculan una vez por terreno. En cuanto haya algo que se mueva (Fase 3) habrá que revisarlo.
- La foto ya trae sus propias sombras; las de la escena se suman. El sol se ha puesto al sureste para que discrepen poco.
- Three.js va en un fichero aparte (257 kB comprimido) que se descarga al entrar en 3D. En pantallas táctiles la foto se reduce a 2048 px.
- Medido en una gráfica integrada AMD Renoir a 1280 × 800: unos 4 ms por imagen en 3,5 ha y 6 ms en una parcela de 1 km (60 fps exigen menos de 16). El panel donde se probó limita los fotogramas, así que los 60 fps no se han visto directamente. Falta probar en un móvil real.
- Primera vez en la parcela de 1 km: terreno a los 2,5 s y foto a los 7 s.

## Notas del paso 7

- La cámara 3D arranca enseñando lo mismo que el mapa (centro, escala, giro e inclinación: `poseOfMap`), aparece encima con un fundido y vuela a su sitio en 1,3 s. Al volver hace lo contrario.
- Empieza con un teleobjetivo de 8° y lo abre hasta 45° por el camino. Así el relieve se ve casi plano al principio y la linde coincide con la del mapa también en cuestas fuertes.
- Al volver al mapa la escena se esconde, no se destruye: conserva terreno, foto y cámara mientras no se cambie de parcela o se edite. Al recargar la página la cámara vuelve a la vista general.
- Hasta que está la foto (2,5 s de espera como mucho) se sigue viendo el mapa. Si falla el relieve, el aviso sale sobre el mapa.
- Con «reducir movimiento» activado en el sistema no hay vuelo ni fundido.

## Notas del paso 8

Pruebas de recorrido en `web/e2e`, en escritorio y en tamaño móvil, sobre la versión de producción:

- `npm run e2e` imita al IGN y al Catastro (`backend/tests/e2e_server.py`): no necesita internet y va también en la integración continua. Recorre buscar, dibujar, guardar, ver en 3D, girar, volver, recargar y borrar, y provoca los fallos de abajo.
- `npm run e2e:real` consulta los servicios de verdad con tres parcelas del Catastro y deja capturas en `web/e2e/capturas`: llana (18178A00500032, Santa Fe, 1 % de pendiente), ladera (18142A01800047, Motril, 30 %) y Canarias (38017A03000206, Granadilla de Abona, 42 %).

Errores:

- Las consultas al IGN y al Catastro que se cortan o dan un 502, 503 o 504 se repiten una vez. El buscador espera 8 s por intento; el resto, 20 s.
- Si no llegan las teselas del mapa, sale un aviso con «Reintentar». Fuera de España no hay teselas y no se avisa.
- Sin gráficos 3D en el navegador, se explica y la lista de parcelas sigue funcionando. Un fallo inesperado muestra un mensaje, no una página en blanco.
- Si el móvil retira la gráfica a la página y la devuelve, el terreno se vuelve a pintar.

Móvil: el panel reserva sitio para los datos del relieve; antes crecía al llegar y tapaba parte de la parcela.

Carga progresiva: se ve el mapa hasta que hay terreno, y el terreno sin foto si esta tarda más de 2,5 s.

Sin comprobar: un teléfono de verdad (gestos y fluidez) y Safari. Las pruebas usan Chrome y dibujan sin tarjeta gráfica, así que no miden la fluidez.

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
