# El mar se consulta desde el servidor: diseño

Aprobado el 29/11/2026.

## Para qué

Que las consultas a Open-Meteo no crezcan con los usuarios: las hace la VPS y los celulares leen su copia.
No resuelve la licencia: el plan gratuito de Open-Meteo es solo para uso no comercial (pendiente de aclarar).

## Formas consideradas

1. Cada celular consulta Open-Meteo (como estaba): crece con los usuarios.
2. La VPS guarda una copia por playa en `data/mar/<id>.json` y la app la lee. **Elegida.**
3. Un solo archivo con todas las playas: cada celular bajaría 44 para usar unas 9.

## Reglas

- La VPS actualiza **cada 3 horas** las 44 playas (oleaje, viento, mareas y periodo pico).
- No existía una tarea horaria (solo la diaria de las 6 y la de abrir la página): se añade un cron propio **cada 15
  minutos** que solo consulta si la copia tiene 2 h 50 min o más. Con 3 h justas, unos segundos de menos la saltaban.
- Si falla oleaje o viento, se conserva la copia anterior y se reintenta. Si falla solo el periodo pico, se guarda sin
  él y Surf usa el promedio avisando.
- La app muestra la hora de la consulta del servidor y no consulta Open-Meteo.

| Antigüedad de la copia | En la app |
|---|---|
| hasta 3 h 5 min | normal |
| más, hasta 4 h | aviso de que no se actualizó, con la hora |
| más de 4 h | aviso; nada en verde (lo rojo sigue rojo) |
| sin copia | "No pude obtener el mar", sin semáforo |

## Restricciones

- La CSP sigue permitiendo Open-Meteo: la versión anterior guardada en un celular todavía lo consulta.
- El código nuevo de la app va en un archivo nuevo (actualización a medias del service worker).
- La tarea del mar no depende del DHN y comparte con él el candado solo al armar el sitio.
