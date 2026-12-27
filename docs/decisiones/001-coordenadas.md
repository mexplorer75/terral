# 001. Coordenadas

**Decisión.** Se guarda `[lon, lat]` en GeoJSON. La escena usa metros alrededor del centro de cada parcela, con una
Transversa de Mercator propia: este = `+x`, altura = `+y`, norte = `-z`.

**Por qué no UTM 30 en la escena.** El IGN extiende ese huso a toda España, pero lejos de su eje deforma y gira:

| Lugar | Error de longitud | Giro respecto al norte |
|---|---|---|
| Motril | -0,04 % | -0,3° |
| Badajoz | +0,11 % | -2,5° |
| Girona | +0,24 % | +3,9° |
| Menorca | +0,42 % | +4,6° |

Con el marco local, el error a 1 km del centro es menor de 1 mm. Lo comprueba `backend/tests/test_frame.py`.

**Reglas**

- UTM (EPSG:25830, o 4083 en Canarias) solo se usa para pedir datos al IGN.
- El origen se fija al crear la parcela y no cambia al editar el contorno.
- Servidor y navegador deben dar lo mismo: `contracts/frame-cases.json`.
- El valor de una celda de relieve está en su centro. Olvidarlo desplaza el relieve 2,5 m respecto a la foto.
- Las alturas se piden en ASC, con la caja ajustada a la malla. El GeoTIFF pierde los decimales.
- Una única función `heightAt(x, z)` dará la altura a árboles, sensores, avatares e invernaderos, e interpolará sobre los mismos triángulos que se dibujan.
