# Fase 2: elementos de la finca

Caminos, balsas, casetas, vallas y bancales, dibujados a mano sobre la foto en la vista 3D («Finca»). **No se detectan solos**: la
aplicación no sabe qué hay construido hasta que alguien lo dibuja.

## Dibujar

| Elemento | Cómo | Qué se puede cambiar |
|---|---|---|
| Camino | Puntos de punta a punta; entre ellos va en curva | Ancho; tierra, grava u hormigón |
| Balsa | Puntos del borde; se acaba tocando el primero | Altura del borde; tierra con lámina u hormigón |
| Caseta | Un toque en su centro | Ancho, largo, alto y giro; teja, chapa o cubierta plana |
| Valla | Puntos, o «Seguir toda la linde» | Altura |
| Bancal | Una línea por su borde, a lo ancho de la cuesta | Muro de piedra o talud de tierra; alto |

Se elige tocándolo en la escena o en la lista. Sus puntos se arrastran; para añadir o quitar uno ya terminado hay que
dibujarlo otra vez. Todo se puede deshacer y se guarda solo. El siguiente de cada tipo sale con las medidas del último.

Se puede dibujar fuera de la linde (un camino de acceso, por ejemplo), hasta donde llega el terreno.

## Bancales

El relieve del IGN suaviza los bancales y se ven como una cuesta. Una línea marca el borde de uno: ahí se levanta el muro y el
terreno queda llano por arriba y por abajo, hasta que se encuentra con la ladera. Entre dos líneas seguidas queda un bancal
entero. Árboles, sensores, casetas, vallas y avatares se apoyan en el terreno nuevo.

- **Qué lado es el de arriba** lo dice el relieve; da igual en qué sentido se dibuje.
- **Alto del muro:** en «Auto», el que haga falta para que quede llano hasta la línea siguiente, con 3 m como mucho por cada
  lado. Sin otra línea, 2 m. Puesto a mano, no pasa de lo que cabe hasta la siguiente.
- En las puntas, el muro baja hasta quedarse en nada. En llano no sale: no hay desnivel que separar.
- Donde hay un camino dibujado, el terreno conserva su cuesta y sirve de rampa.

**El alto es una estimación**, no una medida: lo que se quita de un lado rellena el otro. Los datos de relieve del panel de la
parcela siguen siendo los del IGN.

## Qué es real y qué no

- El sitio y la forma son los que se dibujen. La foto es la referencia: PNOA, a 25 cm por píxel.
- Puertas, ventanas, tejas, postes y colores son genéricos (`web/src/farm/build.ts`). Texturas generadas en `kit.ts`.
- **El nivel del agua no es un dato**: siempre se dibuja 40 cm por debajo del borde.
- Salvo en los bancales, el terreno no se excava. El borde de la balsa va por encima del suelo más alto que toca, así que en una cuesta fuerte sale
  un talud alto del lado de abajo. El suelo de la caseta queda a ras del punto más alto.
- Los árboles que caen dentro de una balsa, una caseta o un camino no se enseñan ni se cuentan. Al quitar el elemento,
  vuelven.

## Guardado

Tabla `farms`, una fila por parcela con la lista entera (`GET` y `PUT /api/parcels/{id}/farm`), en metros de escena. Con la
misma parcela abierta en dos ventanas gana la última que guarde. El historial y el guardado son los mismos que los de los
árboles (`web/src/history.ts`, `web/src/useSavedList.ts`).

## Cómo se allana el terreno

`web/src/scene/terraces.ts` mira la ladera a los dos lados de cada línea, metro a metro, y corta los triángulos del relieve por
el muro y por donde lo llano se encuentra con la cuesta. Así el muro tiene su forma exacta aunque el relieve tenga un punto
cada 2,5 m. El resultado es otro `HeightField`: quien pregunta por la altura del suelo no nota la diferencia. Se rehace al
dejar de arrastrar: unos 0,2 s con seis líneas de 160 m y medio segundo con quince.

## Pendiente

- El Catastro publica los contornos de los edificios (`wfsBU.aspx`): se podrían traer las casetas ya dibujadas. Comprobado
  que responde en Motril; sin hacer.
- Puertas en las vallas.
- Con el teclado se puede deshacer, borrar y terminar, pero no dibujar ni mover puntos.
