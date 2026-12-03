# Bloque "Clima del día", minimizado y expandible

Fecha: 2026-12-03 · Estado: por aprobar

## Qué y para qué

La sección de avisos de SENAMHI ocupa mucho y muestra cosas que no tocan a las playas en pantalla. Se reemplaza por un
solo bloque, **cerrado por defecto**, que dice de un vistazo el clima y el pronóstico del día, y al abrirlo da el detalle.

## Metas, no metas y lo que no debe pasar

- **Metas:** clima y pronóstico en cerrado, con radiación UV y otros factores; solo avisos que puedan tocar las playas
  en pantalla.
- **No metas:** cambiar el semáforo; cambiar "Comparte el día"; avisos por playa según el mapa.
- **No debe pasar:** que el fallo al leer avisos quede escondido dentro del bloque cerrado; que se oculte un aviso por
  duda; que un dato de modelo parezca medido; que al llegar datos el bloque abierto se cierre.

## Comprobado

Open-Meteo devuelve por hora, para una playa, índice UV, visibilidad, sensación térmica, humedad, lluvia y su
probabilidad, nubes; y por día, salida y puesta del sol. Probado el 2026-12-03 para Yuyos. Son datos de modelo.

## Enfoques

- **A. Un bloque con la playa "mejor opción" (elegido por el usuario).** Compacto; el clima de las otras playas no se ve
  en el bloque.
- B. El clima en cada tarjeta: mejor para comparar, alarga la pantalla.
- Datos: se piden en la consulta que la VPS ya hace a Open-Meteo (mi decisión). Desde el celular serían más consultas
  por usuario.

## Diseño

### De qué playa y de qué día

La "mejor opción" del día elegido (Hoy, Mañana, Pasado). Si no hay, la primera de la lista. El título la nombra. Va donde
hoy está la sección de avisos.

### Cerrado

```
CLIMA DE HOY · Yuyos                                            ⌄
Cielo cubierto temprano, nubes dispersas… (texto de SENAMHI)
24–28 °C · UV 10 muy alto · Niebla 7–9 h · Sensación hasta 33 °C
⚠ 2 avisos de SENAMHI: llovizna, calor de día
```

- **Texto del día:** el de SENAMHI para la localidad de la playa, **tal cual** (no se resume: no hay forma fiable). Sin
  pronóstico de SENAMHI, la etiqueta de sol y nubes que la app ya calcula.
- **Temperatura:** mínima y máxima del aire en la ventana de 06 a 19 h.
- **UV:** máximo del día, redondeado: 0–2 bajo, 3–5 moderado, 6–7 alto, 8–10 muy alto, 11 o más extremo.
- **Niebla:** horas de la ventana con visibilidad menor de 1 km. Si no hay, pero baja de 5 km, "Neblina". Si no, nada.
- **Sensación:** máxima de la ventana, solo si supera en 2 °C o más a la máxima del aire.
- **Lluvia:** solo si suma 0,1 mm o más en la ventana, con las horas.
- **Avisos:** cantidad y nombre corto. Si no se pudieron leer: "⚠ No pude comprobar los avisos de SENAMHI", visible
  sin abrir. Sin avisos: la línea no aparece.

### Abierto

- Tabla hora a hora (06–19): UV, visibilidad, sensación, lluvia (mm y probabilidad), humedad.
- Salida y puesta del sol.
- Pronóstico SENAMHI con localidad, máxima y mínima.
- Avisos: título corto, "Hasta el <fecha> · nivel máx. <color>". Una sola vez al pie: "Avisos generales: en tu playa
  pueden no aplicar", con enlace a SENAMHI y la hora de lectura.
- Nota: "UV, visibilidad y sensación son de modelo (Open-Meteo), no medidos. La visibilidad es en el aire, no en el
  agua."
- Se recuerda abierto mientras la página siga abierta, también cuando llegan datos nuevos.

### Qué avisos se muestran

Además de lo ya oculto (temperatura nocturna; solo sierra, selva o friaje):

- Zona según la región de **todas las playas en pantalla**: norte = Tumbes, Piura, Lambayeque, La Libertad; centro =
  Áncash, Lima, Callao, Ica; sur = Ica, Arequipa, Moquegua, Tacna.
- Se oculta un aviso solo si su título dice "costa" o "litoral" seguido de zonas y **ninguna** coincide. Si no se
  entiende la zona, se muestra.
- Título corto: sin "(extensión del aviso N)", sin "y sierra", en minúsculas normales; sin número de aviso.

El filtro usa el título, no el mapa: si SENAMHI titula mal, podría ocultar un aviso. El enlace a todos queda en el
bloque abierto.

### Tarjetas de playa (mi decisión; corregir si no)

La línea de SENAMHI, hoy a la vista en cada tarjeta, pasa dentro de su detalle desplegable. Así no se repite y las demás
playas no pierden su pronóstico.

### Datos y publicación

- La copia del mar de cada playa suma los datos nuevos. Siguen siendo dos consultas a Open-Meteo para todo el catálogo.
- Una copia sin los campos nuevos (anterior, o guardada en el celular) no rompe nada: se omite lo que falte.
- Copia del mar con más de 4 h: el bloque avisa que los datos son antiguos.
- Al publicar hay que regenerar las copias del mar en la VPS; se consulta antes.

## Pruebas

Reglas de UV, niebla, sensación y lluvia en sus límites; filtro por zona con títulos reales (incluida "Lluvia en Tumbes
y Piura", que no nombra "costa" y se muestra siempre); copia sin campos nuevos; el semáforo no cambia. En el navegador,
a ancho de celular: abierto, cerrado y sin SENAMHI.

## Queda a criterio de quien programa

Nombres, forma de guardar los datos nuevos y estilo dentro del tema actual.

## Cambio pedido durante la ejecución (2026-12-03)

El usuario pidió incluir los avisos de SENAMHI en la playa y quitar la tarjeta general de avisos.

- Cada tarjeta de playa muestra a la vista la línea de avisos de **su** zona y, en su detalle desplegable, el título,
  la fecha, el nivel máximo y el enlace.
- El bloque "Clima del día" habla de una playa: sus avisos se filtran por esa playa (reemplaza al filtro por todas las
  playas en pantalla).
- Si no se pueden leer los avisos, lo dice el bloque, una sola vez; las tarjetas no repiten el mensaje.

## Cambio pedido tras publicar (2026-12-03)

El usuario pidió quitar el bloque general "Clima del día" y poner esa información arriba de cada tarjeta de playa, en
lugar de la línea de avisos. Cada tarjeta tiene su propio clima, cerrado por defecto y expandible (tabla hora a hora,
sol, pronóstico y avisos de su zona). Ya no hay "mejor opción" en esto. Reemplaza al enfoque A y a la línea de avisos
suelta. Si no se pueden leer los avisos, lo dice cada tarjeta.

## Ajustes posteriores aprobados (2026-12-03)

- Con el clima cerrado, las cifras se rotulan "Modelo:".
- Con el DHN al día y sin aviso para la fecha, el oleaje se marca "normal" (recordando que puede emitir uno nuevo). No
  aplica con datos viejos o ausentes, aviso ilegible o playa fuera de los tramos. El semáforo no cambia.
- Cada tarjeta permite compartir su playa: imagen vertical 1080×1920 y mensaje de WhatsApp con el veredicto, el
  semáforo hora a hora, ola, viento y ráfaga, oleaje del DHN, clima, avisos (o que no se comprobaron) y, si la hay, la
  alerta de tsunami. "Comparte el día" no cambia.

## Rediseño de la imagen por playa (2026-12-03)

El usuario la encontró poco impactante: la imagen ahora reproduce la ficha (distintivo de color, tres cifras con ícono,
sol y aire, barras hora a hora, clima y avisos) y suma los cuatro escalones del oleaje del DHN y la temperatura del
agua de la zona (con fuente y fecha).

