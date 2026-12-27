# Fase 1: de una parcela en el mapa a su terreno en 3D

**Terminada cuando** alguien busca un lugar, dibuja una parcela real, la guarda, la ve en 3D con su relieve y su
ortofoto, recarga la página y todo sigue ahí.

Ya está hecho: marco local, cliente del IGN, mapa con foto aérea y mapa base, identidad visual inicial y los
**pasos 1, 2 y 3** (guardar, dibujar y buscar). Siguiente en la lista: el paso 4, el relieve.

| Paso | Qué se construye | Se acepta cuando |
|---|---|---|
| 1. Parcelas ✓ | Tablas y API para crear, leer, editar y borrar; superficie y medidas geodésicas en el servidor | Un contorno que se cruza se rechaza; la superficie coincide con `pyproj.Geod` |
| 2. Dibujo ✓ | Poner, mover, insertar y quitar vértices; deshacer; medidas en vivo; ratón, táctil y teclado | Al guardar y recargar, los vértices no se mueven más de 1 cm |
| 3. Búsqueda ✓ | Pueblo, vía, dirección o código postal con CartoCiudad; referencia catastral con el Catastro; coordenadas | «Motril» lleva a Motril. `candidates` devuelve 0,0: la posición sale de `find` |
| 4. Relieve | El servidor remuestrea el MDT a teselas del marco local; caché en disco y bordes sin grietas | Los vértices coinciden con el MDT interpolado; un fallo del IGN da un error claro |
| 5. Ortofoto | Foto remuestreada a la misma tesela local que el relieve, corrigiendo el giro de UTM | Un cruce de caminos cae en el mismo punto en mapa y 3D, con menos de 1 m de error, en Motril y en Menorca |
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
