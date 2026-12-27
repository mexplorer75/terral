# Fase 2: árboles

Cada árbol de la escena sale de una copa vista en la foto aérea de la parcela. **No hay IA**: son reglas fijas sobre
color, forma y contraste (`backend/src/terral/trees.py`). Puede faltar o sobrar alguno, y la pantalla lo dice.

## De dónde sale cada dato

| Dato | Origen |
|---|---|
| Posición, ancho de copa y color | Ortofoto PNOA, a 25 cm por píxel |
| Altura «del LiDAR» | Modelo de vegetación del IGN (`mdsn_v025`, 2,5 m), si es creíble para ese ancho |
| Altura estimada | `0,3 + 1,6 × radio`, una regla aproximada para frutales |
| Forma, ramas y hojas | Inventadas: un frutal genérico. La foto no dice la especie |

El LiDAR de ese modelo es más antiguo que la foto: un árbol joven o replantado no aparece en él y se estima.

## Fuentes descartadas

- **Nube de puntos PNOA-LiDAR, 3.ª cobertura** (5 puntos/m² o más). Es la mejor, pero el Centro de Descargas pide pasar un
  control antirrobots y no se puede automatizar. Queda la vía de que una persona baje el fichero y la aplicación lo lea.
- **Mapa mundial de alturas de Meta y WRI** (1 m). Desplazado 10 m o más en Motril y Santa Fe, olivos a 0-1 m y un tejado
  tomado por un árbol de 8 m.

## Cuánto acierta

Mirado a ojo sobre zonas de 80 × 80 m; no hay un recuento de campo con el que compararlo.

| Zona | Resultado |
|---|---|
| Olivares con copas separadas (Jaén, Córdoba, Granada, Sevilla) | Casi todas, con pocas repetidas |
| Cítricos en hilera tupida (Alicante) | La mayoría; se saltan copas sueltas dentro de la hilera |
| Aguacates densos (Motril) | Muchas; donde las copas forman un manto se pierden bastantes |
| Monte bajo y bordes de camino | Regular: matas y sombras tomadas por árboles pequeños. En la ladera de Motril (323) y en Tenerife (1075) la mayoría son matas |

Falla sobre todo con copas que se tocan, sombras de edificios o taludes y setos.

## Corregir a mano

«Corregir árboles», en el panel de la vista 3D: elegir uno para moverlo, cambiarle ancho y altura o quitarlo; añadir
tocando el suelo; y marcar una zona para quitar muchos. Todo se puede deshacer y se guarda solo.

- Las correcciones van en la tabla `tree_edits`, aparte de lo detectado (`data/trees/`), y se aplican encima en el
  navegador (`web/src/trees/edits.ts`). Repetir la búsqueda no las borra.
- Si una búsqueda nueva mueve un poco un árbol corregido, se reconoce por cercanía (1 m o tres cuartos de su radio).
- Al encoger el contorno, lo puesto a mano que quede fuera deja de verse, pero no se pierde.
- Cada guardado envía la lista entera. Con la misma parcela abierta en dos ventanas gana la última que guarde.
- Deshacer dura hasta que se cierra la vista. Después queda «Volver a lo detectado», que quita todas las correcciones.
- Con el teclado se puede quitar, deshacer y cambiar medidas, pero no elegir, añadir ni mover.

## Rendimiento

- Búsqueda: 2-3 s en una parcela de 2 ha y 34 s en la de 1 km de lado, solo la primera vez. Se guarda en `data/trees/`
  hasta que cambie el contorno o `_VERSION`. Mientras, el terreno se puede recorrer.
- Dibujo: tres niveles de detalle por distancia. Con 14.849 árboles, entre 15 y 20 fotogramas por segundo, frente a 30 sin
  árboles, en el navegador integrado de un ordenador de sobremesa. Sin medir en un móvil real.

## Pendiente

- Los árboles de fuera de la linde siguen siendo solo foto.
