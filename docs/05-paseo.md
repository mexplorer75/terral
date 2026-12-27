# Fase 3: recorrer la finca a pie o volando

«Caminar» baja la cámara hasta una persona; «Volar», hasta un cernícalo que la ve desde arriba. Una vez dentro se cambia de
uno a otro sin salir. **Falta el gato**: la fase 3 no está cerrada.

## Volar

| | Teclado y ratón | Móvil |
|---|---|---|
| Volar | W A S D o flechas | Palanca |
| Ir deprisa | Mayús | Palanca hasta el borde |
| Subir y bajar | Espacio y C | Los dos botones de flecha |

Lo demás, como a pie. Echa a volar 45 m por encima de lo que tiene debajo y el panel dice a qué altura del suelo va. Va a
10 m/s, o a 24 deprisa, y sube hasta 300 m. No choca: pasa por encima de árboles, casetas, balsas y vallas. No se posa ni sale
del terreno. Al cambiar a persona, esta aparece en el sitio libre más próximo de la parcela.

## Andar

| | Teclado y ratón | Móvil |
|---|---|---|
| Andar | W A S D o flechas | Palanca |
| Correr | Mayús | Palanca hasta el borde |
| Mirar | Arrastrar, o Q y E | Arrastrar |
| Acercar la cámara | Rueda | — |
| Ver con sus ojos o desde detrás | V o el botón | El botón |
| Salir | Esc o el botón | El botón |

Se empieza en el sitio libre más próximo al punto que miraba la cámara, siempre dentro de la linde. Al salir se vuelve a la
vista que había. Anda a 1,5 m/s y corre a 4,5 m/s.

## Con qué choca

- **Troncos**, no copas: las hojas entre la cámara y la persona se apartan solas.
- **Casetas y vallas.** Las vallas no tienen puertas: si una rodea toda la parcela, no se puede salir de ella.
- **Balsas**, hasta el pie del talud: no se sube al borde.
- El final del terreno. La linde no para.

No hay límite de pendiente: el muro de un bancal se sube o se baja de un salto. Si se ocultan los árboles, tampoco estorban.

## Qué es real y qué no

- El suelo y las distancias son los del relieve del IGN: la persona mide 1,75 m y los pies pisan esa altura.
- El **grano del suelo** que aparece de cerca es inventado (`web/src/scene/grain.ts`). La foto tiene 25 cm por píxel y a pie
  sería un borrón; el color sí es el suyo.
- La persona no representa a nadie. Ella y el cernícalo están generados en el código, sin modelos ni animaciones de terceros.
- El cernícalo tiene el tamaño de uno de verdad (unos 75 cm de punta a punta), pero vuela más deprisa y más alto si se le
  pide. Que esté no quiere decir que los haya en la finca.

## Cómo está hecho (`web/src/avatar`)

- `solid.ts` convierte piezas redondeadas en una malla continua; `person.ts` describe el cuerpo y su esqueleto. Se genera
  la primera vez que se camina, en cerca de un segundo.
- `gait.ts` calcula el paso. El pie que pisa retrocede a la velocidad de la marcha, así que no patina, y se adapta a la
  cuesta.
- `obstacles.ts` tiene el suelo y los estorbos; `walk.ts`, el movimiento y la distancia de la cámara. No dependen de la
  figura: valen para otros avatares.
- `bird.ts` hace el cernícalo pluma a pluma y sus posturas; `flight.ts`, el vuelo.
- `avatars.ts` reúne lo propio de cada uno. Otro avatar se añade ahí.
- `Walker.tsx` lo une en la escena. `CameraRig` cede la cámara (`lend`) y la recupera (`recover`).
- La sombra es una mancha en el suelo, que se pierde al subir. Rehacer las sombras a cada paso costaría dibujar todos los árboles.
- A pie y parado, no se dibuja nada. El pájaro aletea siempre, salvo que el sistema pida menos movimiento.
