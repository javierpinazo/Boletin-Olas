# Boletín Olas multideporte: diseño

## Para qué

La app hoy solo responde "¿se puede remar en mar calmo?". Pasa a responder lo mismo para cinco grupos de deportes
acuáticos en Perú, cada uno con su semáforo y mostrando lo que le importa.

**Metas:** pestañas por deporte con enlace propio; perfiles en un solo archivo; SUP como deporte por defecto con el
mismo semáforo que hoy.

**No incluye:** páginas separadas para buscadores, playas distintas por deporte, ventana horaria por deporte,
corrientes, visibilidad, calidad sanitaria del agua, registro de salidas para otros deportes.

**Sería un fracaso si:** cambia algún color de SUP, un deporte sale en verde con una alerta de seguridad, o la app se
rompe en celulares que aún tienen la versión anterior en caché.

## Formas consideradas

1. **Pestañas con enlace propio** (`/#surf`) en una sola página. Un solo código; no cambia nginx ni la forma de abrir
   sin conexión. Los buscadores no las ven como páginas separadas.
2. **Una página por deporte** (`/surf/`). Título y descripción propios; hay que generarlas y cambiar `sw.js`.
3. Copiar la app por deporte: descartada, cada arreglo se repetiría cinco veces.

**Elegida: 1.** Aparecer en Google por deporte no es necesario ahora; se puede pasar a la 2 con los mismos perfiles.

## Pestañas

| Pestaña | Enlace | Incluye |
|---|---|---|
| SUP/Kayak | `#sup` | paddle, kayak |
| Surf | `#surf` | surf |
| Viento | `#viento` | kitesurf, windsurf, wing |
| Buceo | `#buceo` | buceo, snorkel, pesca |
| Nado | `#nado` | nado en mar abierto |

- Van encima de las pestañas de día. No hay otro selector.
- Qué se abre: el enlace si es válido; si no, el último deporte usado; si no, SUP. Abrir o tocar una pestaña lo guarda
  en el navegador. Si no se puede guardar, la app funciona igual.
- "Mis playas" y el día elegido se mantienen al cambiar de pestaña. Cambiar de pestaña no vuelve a pedir el mar.
- En un celular de 360 px las cinco deben verse y poder tocarse (alto mínimo 44 px).

## Reglas comunes

- Una hora toma el peor color de sus factores. Una playa queda verde con 2 horas verdes seguidas, entre las 6 y las 19 h.
- Tsunami: todo en rojo. DHN moderado: amarillo. DHN fuerte o muy fuerte: rojo, **también en surf**.
- Sin aviso del DHN al día: tope amarillo.
- Dato que falta y el perfil necesita: amarillo.
- La ola siempre se corrige por la orientación de la playa respecto de la dirección de la ola.
- **De tierra** (terral, offshore): viento que llega a 70° o menos de la dirección opuesta a `orientacion`.
- 1 nudo = 1,852 km/h. Los datos siguen en km/h por dentro; en Surf, Viento, Buceo y Nado se muestran en nudos y en
  SUP en km/h, como hoy.

## Factores de la zona de remo

| Deporte | Factor de ola (`factorOla`, `factorOlaDhn`, aprendido) | Factor de viento (catálogo, aprendido) |
|---|---|---|
| SUP, Nado | sí | sí |
| Surf, Viento, Buceo | no | no |

Los factores describen la zona protegida donde se rema. Nado supone esa misma zona. El registro de salidas solo
aparece en SUP.

## Umbrales

Los marcados con * son propuestos: no vienen del pedido y hay que calibrarlos en el agua.

### SUP/Kayak (sin cambios)

| Factor | Verde | Amarillo | Rojo |
|---|---|---|---|
| Ola | ≤ 0,8 m | ≤ 1,3 m | más |
| Período promedio (con ola > 0,6 m) | ≤ 12 s | > 12 s | > 14 s con ola > 0,8 m |
| Viento | ≤ 15 km/h | ≤ 25 km/h | más |
| Viento de tierra | ≤ 8 km/h | ≤ 15 km/h | más |
| Ráfagas | ≤ 25 km/h | ≤ 40 km/h | más |

El pedido decía "ola < 0,8 m, viento < 10 nudos"; se decidió mantener los valores actuales.

### Surf

| Factor | Verde | Amarillo* | Rojo* |
|---|---|---|---|
| Ola | 1 a 2,5 m | 0,7 a menos de 1 m, o más de 2,5 hasta 3 m | menos de 0,7 m o más de 3 m |
| Período pico | > 12 s | 12 s o menos | no hay |
| Viento de tierra | ≤ 15 nudos* | ≤ 20 nudos | más |
| Otro viento | ≤ 8 nudos* | ≤ 15 nudos | más |

Ráfagas y marea no cuentan. La altura es la del modelo mar afuera, no la de la rompiente.

**Período pico:** sale del modelo ECMWF de Open-Meteo (`ecmwf_wam025`, `wave_peak_period`), en una consulta aparte.
El 29/11/2026 tenía dato en 41 de 44 playas (faltaban Huanchaco, Cerro Azul e Ilo). Sin dato pico se usa el período
promedio con el mismo umbral, que es más exigente, y la ficha lo dice. Si la consulta falla, no afecta a los demás
deportes.

### Viento (kite, windsurf, wing)

| Factor | Verde | Amarillo* | Rojo* |
|---|---|---|---|
| Viento | 14 a 25 nudos | 10 a menos de 14, o más de 25 hasta 30 | menos de 10 o más de 30 |
| Viento de tierra | no hay | no hay | siempre |
| Ráfaga ÷ viento (desde 10 nudos) | ≤ 1,7* | ≤ 2 | más |
| Ráfaga máxima | ≤ 35 nudos* | ≤ 40 nudos | más |

Ola, período y marea no cuentan; el oleaje peligroso queda cubierto por el DHN.

### Buceo, snorkel y pesca

| Factor | Verde | Amarillo* | Rojo* |
|---|---|---|---|
| Ola | < 1 m | 1 a 1,5 m | más de 1,5 m |
| Marea | hasta 2 h antes o después de una bajamar* | el resto | no hay |
| Viento* | ≤ 12 nudos | ≤ 18 nudos | más |
| Viento de tierra* | ≤ 8 nudos | ≤ 12 nudos | más |

La marea sale del nivel del mar del modelo, hora por hora: es aproximada. Sin ese dato, amarillo. Pesca desde orilla
y desde bote comparten perfil. La pantalla avisa que no hay datos de visibilidad ni de corrientes.

**Consecuencia a tener presente:** con la ola sin factor de remo, en los últimos 90 días la ola estuvo bajo 1 m en
0 % de las horas en Punta Hermosa, 13 % en Máncora y 44 % en Paracas (medido sin corregir por orientación). Habrá
playas que casi nunca salgan en verde.

### Nado en mar abierto (todo el perfil es propuesto*)

| Factor | Verde | Amarillo | Rojo |
|---|---|---|---|
| Ola | ≤ 0,8 m | ≤ 1 m | más |
| Período promedio | igual que SUP | igual que SUP | igual que SUP |
| Viento | < 10 nudos | 10 a 15 nudos | más |
| Viento de tierra | ≤ 8 km/h (como SUP) | ≤ 15 km/h | más |
| Ráfagas | igual que SUP | igual que SUP | igual que SUP |

La temperatura del mar se muestra como referencia y no cambia el color. La pantalla avisa que no hay datos de
corrientes ni de calidad sanitaria del agua.

## Qué cambia en pantalla

- Cada pestaña dice su deporte: titular, mensajes sin bloque apto, motivos, gráficos, cuadro hora a hora e imagen y
  texto para compartir. Ninguna fuera de SUP habla de "remo".
- Los colores de cifras y barras salen del perfil elegido.
- La ficha de playa destaca: SUP, ola, viento y ráfagas (como hoy); Surf, ola, período y viento con "de tierra" o no;
  Viento, viento, ráfagas y dirección; Buceo, ola, viento y horas de bajamar; Nado, ola, viento y ráfagas.
- La escala "Mar calmo / movido" se usa en SUP y Nado. En los otros, sin bloque apto, el titular nombra el factor que
  más limita ("Poca ola", "Falta viento", "Mucha ola").
- Fuera de SUP y Nado se quitan las notas sobre factores de la zona de remo.
- Aviso de "orientación sin verificar" en las playas no verificadas: en ellas "de tierra" puede estar mal.
- Fases de la Luna, DHN, temperatura, combustible y "Mis playas" siguen en todas las pestañas.

## Textos de la portada

- Título: `Boletín Olas · Mar y viento para deportes acuáticos en Perú`
- Frase bajo el nombre: `Mar y viento para tu deporte · Perú`
- Descripción (`index.html`, `manifest.json`, `package.json`): `Semáforo de mar y viento en playas del Perú para SUP y
  kayak, surf, kite, windsurf y wing, buceo, snorkel y pesca, y nado en mar abierto.`
- El README se actualiza igual.

## Restricciones

- Perfiles en `site/js/sports.js`: umbrales, etiquetas y qué factores usa cada deporte. Lo que no depende del deporte
  (ventana, horas máximas del DHN, tabla de exposición, grifos) sigue en `config.json`.
- `config.json` conserva sus `umbrales` y `playas` unas semanas, para la versión anterior en caché.
- `sw.js`: subir `VERSION` y añadir `sports.js` a la lista.
- Sin dependencias nuevas. Se mantiene la política de seguridad actual (sin estilos en línea; texto remoto solo como
  texto).
- Las salidas ya guardadas siguen sirviendo.

## Cómo se comprueba

- Las pruebas actuales de SUP siguen pasando sin cambiar sus resultados esperados.
- Una prueba compara el resultado completo de SUP antes y después con los mismos datos.
- Pruebas de límites exactos por cada perfil, incluidas seguridad común, factores y período pico ausente.
- Prueba en local en el navegador, a ancho de celular, antes de mostrar el diff.
- No se despliega sin ver el diff y las instrucciones de prueba, y sin tu visto bueno.

## Queda a criterio de quien programa

Estructura interna del cálculo, formato de `sports.js`, nombres de funciones, clave de guardado y detalles de estilo.

## Cambios pedidos después de la primera entrega

Reemplazan lo que digan las secciones anteriores sobre estos puntos.

- La pestaña "SUP/Kayak" se llama **Paddle/kayak** y puede partirse en dos líneas.
- **Cada deporte tiene su propia lista de playas** (antes "Mis playas" era común). Paddle conserva la clave de guardado
  anterior. Al abrir el panel, las playas sugeridas aparecen ya elegidas.
- Sugeridas (campo `playas` de `sports.js`): Paddle, las 4 de siempre; Surf, Punta Hermosa, San Bartolo, Santa María
  del Mar y Cerro Azul; Viento, San Bartolo, Santa María del Mar, Pucusana y Cerro Azul; Buceo, Ancón, La Punta,
  Pescadores y Pucusana; Nado, Punta Hermosa, San Bartolo, Ancón y Pescadores. Salen de las horas verdes de 90 días de
  modelo y de las zonas conocidas, solo entre las playas de Lima y Callao del catálogo. En Viento ninguna pasó de 1 %
  en verde.
- El mar se pide junto para las playas de todas las listas: cambiar de pestaña no vuelve a pedirlo.
- La tarjeta de temperatura del mar es **plegable**: cerrada muestra la temperatura actual y la diferencia con lo
  habitual; el aviso de dato atrasado queda siempre a la vista.
