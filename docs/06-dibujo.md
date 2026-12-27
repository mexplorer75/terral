# Estilo dibujo

El botón «Foto / Dibujo» de la vista 3D cambia cómo se pinta la finca: como en la foto aérea o como un cómic. Todo sigue en
su sitio y con sus medidas. Se recuerda en cada navegador; de salida está la foto.

## Qué cambia

- **Suelo:** la foto alisada y repartida en nueve colores sacados de ella. Fuera de la linde, más pálido.
- **Árboles:** copas de bultos lisos en vez de hojas. El color parte del de la foto, pero **tira a verde y a claro**: para
  juzgar cómo está un árbol hay que mirar la foto.
- **Lo demás:** colores lisos, una sombra de un solo tono y contorno de tinta. El agua lleva trazos; el cielo, nubes de
  adorno.

Para corregir árboles o dibujar la finca se ve mejor el terreno con la foto. Los dos modos sirven.

## Cómo está hecho (`web/src/scene`)

- `comic.ts`: un interruptor que comparten todos los materiales (`inked`). Un material nuevo tiene que pasar por ahí para
  verse bien en los dos estilos.
- `sketch.ts`: alisa la foto (filtro de Kuwahara) y saca la paleta en el navegador. Los bordes de las manchas se calculan al
  pintar, así que son nítidos también a pie.
- `Ink.tsx`: el contorno. Pinta la escena aparte y pone tinta donde la profundidad deja de ser plana.
- `trees/model.ts` (`puffs`): las copas lisas.

Si la foto no carga, el suelo sale de un color y se puede reintentar. Medido en un portátil con gráfica AMD integrada, a
1920×1000: 60 fotogramas por segundo en los dos estilos. **Falta medirlo en un móvil de verdad.**
