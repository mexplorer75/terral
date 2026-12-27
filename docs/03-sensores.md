# Fase 2: sensores

Se colocan a mano en la vista 3D y enseñan la última lectura que ha enviado cada aparato. **La aplicación no genera
lecturas**: si no ha llegado ninguna, pone «Sin lecturas».

## Colocar

«Sensores», en el panel de la vista 3D, y «Añadir sensor»: se toca el suelo, se elige qué mide y se le pone nombre.
Tiene que estar dentro de la linde. Después se puede renombrar, mover o borrar; el tipo no se cambia, porque las lecturas
guardadas dejarían de tener sentido.

| Tipo | Unidad | Límites admitidos |
|---|---|---|
| `temperatura` | °C | -50 a 100 |
| `humedad_ambiente` | % | 0 a 100 |
| `humedad_suelo` | % | 0 a 100 |
| `luminosidad` | klx | 0 a 200 |
| `ph` | pH | 0 a 14 |
| `nivel_deposito` | % | 0 a 100 |

El aparato dibujado es genérico, a tamaño real (`web/src/sensors/model.ts`); la parte que mide cambia con el tipo.

## Enviar lecturas

Cada sensor tiene su clave. Se enseña una sola vez, al crearlo, con una orden lista para copiar; solo se guarda su
resumen SHA-256. «Crear otra clave» anula la anterior.

```
POST /api/sensors/{id}/readings
Authorization: Bearer <clave>

{"readings": [{"value": <medida>, "at": "<fecha ISO 8601 con huso>"}]}
```

- `at` es cuándo se midió. Si falta, vale la hora de llegada.
- Hasta 1000 lecturas por envío. Entran todas o ninguna: una imposible, sin huso o con el reloj mal da 422 y dice cuál es.
- Reenviar no duplica: de cada sensor e instante hay una sola lectura, y vale la primera. Tras un corte basta con repetir.
- Responde `{"saved": n, "repeated": m}`; 401 si la clave no es la suya, 404 si el sensor ya no existe.

La pantalla pregunta cada 15 segundos. Una lectura de más de una hora sale en rojo, con su antigüedad en la ficha.

## Límites

- **Sin cuentas ni HTTPS.** La clave protege la entrada de lecturas, pero quien pueda abrir la aplicación puede borrar
  sensores o cambiarles la clave. No debe abrirse a internet así.
- La API solo escucha en este ordenador. Para un aparato de la misma red hay que arrancarla con `--host 0.0.0.0` y usar
  la dirección del ordenador y el puerto 8100 en vez de `localhost:5180`. Eso la abre a toda la red.
- Solo entrada por HTTP. MQTT, LoRaWAN o la nube de un fabricante necesitan un programa que reenvíe a esta dirección.
- Probado con envíos HTTP, no con un aparato físico.
- Se guarda todo el historial, pero de momento solo se ve la última lectura. Sin gráficas ni avisos.
- Con sensores muy juntos las etiquetas se tapan de lejos: hay que acercarse o usar la lista.
- Colocar y mover necesita ratón o dedo.
