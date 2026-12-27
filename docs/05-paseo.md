# Fase 3: recorrer la finca a pie

«Caminar» baja la cámara hasta una persona que se mueve por la parcela. Es el primer avatar. **Faltan el gato, el pájaro y
el cambio de avatar**: la fase 3 no está cerrada.

## Moverse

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

No hay límite de pendiente: sube cualquier bancal. Si se ocultan los árboles, tampoco estorban.

## Qué es real y qué no

- El suelo y las distancias son los del relieve del IGN: la persona mide 1,75 m y los pies pisan esa altura.
- El **grano del suelo** que aparece de cerca es inventado (`web/src/scene/grain.ts`). La foto tiene 25 cm por píxel y a pie
  sería un borrón; el color sí es el suyo.
- La persona no representa a nadie. Está generada en el código, sin modelos ni animaciones de terceros.

## Cómo está hecho (`web/src/avatar`)

- `solid.ts` convierte piezas redondeadas en una malla continua; `person.ts` describe el cuerpo y su esqueleto. Se genera
  la primera vez que se camina, en cerca de un segundo.
- `gait.ts` calcula el paso. El pie que pisa retrocede a la velocidad de la marcha, así que no patina, y se adapta a la
  cuesta.
- `obstacles.ts` tiene el suelo y los estorbos; `walk.ts`, el movimiento y la distancia de la cámara. No dependen de la
  figura: valen para otros avatares.
- `Walker.tsx` lo une en la escena. `CameraRig` cede la cámara (`lend`) y la recupera (`recover`).
- La sombra de la persona es una mancha bajo los pies. Rehacer las sombras a cada paso costaría dibujar todos los árboles.
- Parado, no se dibuja nada.
