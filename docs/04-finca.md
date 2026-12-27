# Fase 2: elementos de la finca

Caminos, balsas, casetas y vallas, dibujados a mano sobre la foto en la vista 3D («Finca»). **No se detectan solos**: la
aplicación no sabe qué hay construido hasta que alguien lo dibuja.

## Dibujar

| Elemento | Cómo | Qué se puede cambiar |
|---|---|---|
| Camino | Puntos de punta a punta; entre ellos va en curva | Ancho; tierra, grava u hormigón |
| Balsa | Puntos del borde; se acaba tocando el primero | Altura del borde; tierra con lámina u hormigón |
| Caseta | Un toque en su centro | Ancho, largo, alto y giro; teja, chapa o cubierta plana |
| Valla | Puntos, o «Seguir toda la linde» | Altura |

Se elige tocándolo en la escena o en la lista. Sus puntos se arrastran; para añadir o quitar uno ya terminado hay que
dibujarlo otra vez. Todo se puede deshacer y se guarda solo. El siguiente de cada tipo sale con las medidas del último.

Se puede dibujar fuera de la linde (un camino de acceso, por ejemplo), hasta donde llega el terreno.

## Qué es real y qué no

- El sitio y la forma son los que se dibujen. La foto es la referencia: PNOA, a 25 cm por píxel.
- Puertas, ventanas, tejas, postes y colores son genéricos (`web/src/farm/build.ts`). Texturas generadas en `kit.ts`.
- **El nivel del agua no es un dato**: siempre se dibuja 40 cm por debajo del borde.
- El terreno no se excava. El borde de la balsa va por encima del suelo más alto que toca, así que en una cuesta fuerte sale
  un talud alto del lado de abajo. El suelo de la caseta queda a ras del punto más alto.
- Los árboles que caen dentro de una balsa, una caseta o un camino no se enseñan ni se cuentan. Al quitar el elemento,
  vuelven.

## Guardado

Tabla `farms`, una fila por parcela con la lista entera (`GET` y `PUT /api/parcels/{id}/farm`), en metros de escena. Con la
misma parcela abierta en dos ventanas gana la última que guarde. El historial y el guardado son los mismos que los de los
árboles (`web/src/history.ts`, `web/src/useSavedList.ts`).

## Pendiente

- El Catastro publica los contornos de los edificios (`wfsBU.aspx`): se podrían traer las casetas ya dibujadas. Comprobado
  que responde en Motril; sin hacer.
- Puertas en las vallas.
- Con el teclado se puede deshacer, borrar y terminar, pero no dibujar ni mover puntos.
