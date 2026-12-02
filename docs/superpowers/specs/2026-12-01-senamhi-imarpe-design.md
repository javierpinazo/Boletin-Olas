# Pronóstico y avisos de SENAMHI, leídos desde el celular (primera versión)

Fecha: 2026-12-01 · Estado: aprobado (reemplaza al diseño del mismo día que leía las fuentes desde la VPS)

## Qué y para qué

La app no se está equivocando; se quiere que sea **más precisa** sumando fuentes oficiales peruanas. Esta versión añade:

1. En cada playa, el pronóstico de SENAMHI del día elegido para su localidad.
2. Una sección general con los avisos de SENAMHI relacionados con la costa para ese día.

## Metas, no metas y lo que no debe pasar

- **Metas:** las dos cosas, con su fuente, sin retrasar ni romper el semáforo.
- **No metas en esta versión:** avisos por playa; temperatura de IMARPE; cambiar el color del semáforo; estaciones de
  SENAMHI; radiación UV; aguajes; cambiar la imagen o el texto de "Comparte el día".
- **No debe pasar:** que un fallo de lectura se vea como "no hay avisos"; que un dato viejo se vea como actual; que un
  aviso general o su nivel parezcan de una playa; que el pronóstico de una zona amplia parezca propio de la playa; que
  SENAMHI lento o caído demore la pantalla del mar o del DHN.

## Restricciones comprobadas (2026-12-01)

- **La VPS no llega a las fuentes.** SENAMHI no establece conexión (en `www`, puertos 443 y 80, con 45 s de espera;
  causa sin confirmar). IMARPE responde 403 con verificación de Cloudflare contra automatismos, que no se va a saltar.
  El DHN sí responde.
- **El navegador sí puede leer `www.senamhi.gob.pe`**, que envía `Access-Control-Allow-Origin: *`. Probado en Chrome en
  la PC, en una página local con la CSP de nginx más ese dominio: lista de avisos (132 KB) y las 19 localidades de la
  tabla (53–67 KB cada una), todas con el nombre esperado, 3 días y sin caracteres rotos. Otro dominio quedó bloqueado
  por la CSP, como control.
- **`idesep.senamhi.gob.pe` (mapas) no envía CORS:** el navegador no puede saber qué playas cubre un aviso.
- **Sin comprobar:** celular, datos móviles, usuarios fuera del Perú y la app publicada.
- No son APIs documentadas: las páginas o sus permisos pueden cambiar sin aviso.

## Enfoques

- **El celular lee SENAMHI (elegido):** no necesita otro equipo. No permite avisos por playa, cada usuario consulta a
  SENAMHI y un cambio en sus permisos lo corta.
- **Recolector en un equipo en Perú que envía a la VPS:** permite avisos por playa, pero requiere un equipo siempre
  encendido.
- **Pedir acceso a SENAMHI para la VPS:** lo más estable, con plazo y respuesta desconocidos.
- Servicios externos de scraping: no se probaron; añaden un intermediario para sortear filtros.

Sobre el semáforo, el usuario eligió **solo mostrar** los avisos, sin cambiar el color.

## Diseño

### Cuándo y cómo se consulta

- La pantalla se pinta primero. SENAMHI se consulta aparte y la pantalla se actualiza al llegar; nunca entra en la
  espera de la carga principal. Plazo por consulta: 20 s.
- Sin cookies ni `referrer`.
- Se guarda 30 min en el navegador **lo extraído**, no el HTML, con la hora de la lectura. "Actualizar" a la fuerza
  vuelve a pedir, como con los demás datos.
- Pronóstico: solo las localidades de las playas visibles, una consulta por localidad aunque la compartan varias.
- El HTML de SENAMHI es contenido externo: se analiza sin insertarlo ni ejecutarlo, y a la pantalla solo llega texto.
  Los enlaces son direcciones fijas de la app, no tomadas de la página.

### Pronóstico en la tarjeta

- Fuente: `https://www.senamhi.gob.pe/?p=pronostico-detalle&dp=<departamento>&localidad=<código>`. Por cada día
  (`.prono-detalle-hor`): nombre y número del día, `.text-max`, `.text-min` y `.desc`.
- Se muestra "SENAMHI · <localidad>", el texto, la máxima y la mínima del día elegido, sin desplegar la tarjeta. Las
  horas de sol y la temperatura del aire que ya se muestran siguen siendo de Open-Meteo.
- El día se identifica por **nombre y número** (la página no da mes ni año). Si el título no corresponde a la localidad
  esperada, cuenta como lectura fallida.
- Las localidades se declaran en `site/playas.json`, con departamento, código y nombre.

| Playas | Localidad (`dp` / código) |
|---|---|
| puerto-pizarro | Puerto Pizarro (24 / 0222) |
| zorritos | La Cruz (24 / 0221) |
| mancora, vichayito, los-organos, cabo-blanco | El Alto (20 / 0243) |
| lobitos | Talara (20 / 0034) |
| colan, yacila | Paita (20 / 0149) |
| pimentel, santa-rosa, puerto-eten | Chiclayo (14 / 0004) |
| huanchaco, salaverry | Trujillo (13 / 0005) |
| chimbote, vesique, tortugas | Chimbote (02 / 0006) |
| tuquillo | Huarmey (02 / 0258) |
| vegueta, huacho | Huacho (15 / 0032) |
| chancay | Huaral (15 / 0111) |
| ancon, la-punta, yuyos, pescadores-chorrillos, punta-hermosa, san-bartolo, santa-maria-del-mar, pucusana | Lima Oeste / Callao (15 / 0001) |
| cerro-azul | San Vicente de Cañete (15 / 0114) |
| el-chaco, lagunillas | Pisco (11 / 0007) |
| atico | Atico (04 / 0171) |
| quilca | Camaná (04 / 0169) |
| matarani, mollendo | Mollendo (04 / 0157) |
| ilo | Ilo (18 / 0009) |
| vila-vila, boca-del-rio | La Yarada (23 / 0217) |
| punta-sal, pacasmayo, puerto-malabrigo, san-juan-de-marcona, puerto-inca | sin pronóstico |

La asignación se hizo por geografía (SENAMHI no da coordenadas). "Lima Oeste / Callao" es la más amplia.

### Sección general de avisos

- Fuente: `https://www.senamhi.gob.pe/servicios/?p=aviso-meteorologico`, variable `var AVMET_FILAS`:
  `[estado, id, año, título, número, emisión, inicio, fin, horas, nivel]`. Se lee como datos (JSON), sin ejecutar.
- Una sola sección, **"Avisos de SENAMHI en la costa"**, fuera de las tarjetas.
- Entran las filas con estado `v` o `e` cuyo rango inicio–fin, ambos incluidos, contiene el día elegido.
- Se ocultan:
  - los de **temperatura nocturna** (la app mira de 06 a 19 h);
  - los que mencionan **sierra, selva o friaje** y **no** mencionan costa ni litoral.
- Todo lo demás se muestra: ante la duda, se muestra. Así entra "Lluvia en Tumbes y Piura".
- De cada uno: número, título, fechas y **"Nivel máximo del aviso: <amarillo|naranja|rojo>; en tu playa puede ser
  menor o no aplicar"**. Un nivel desconocido se omite. Estilo neutro: sin fondo ni franja del color del nivel, para
  que no se lea como alerta de la playa ni como semáforo. Un enlace a la página de avisos de SENAMHI.

### Cuando falta un dato

| Situación | La app muestra |
|---|---|
| Aún consultando | Nada nuevo; el resto de la pantalla funciona |
| Sin una lectura correcta de avisos en las últimas 3 h (fallo, sin conexión, falta `AVMET_FILAS` o llega vacía) | "No pude comprobar los avisos de SENAMHI", con enlace |
| Falla la consulta y la guardada tiene menos de 3 h | La guardada, con su hora |
| Lectura correcta y ningún aviso para el día | No aparece la sección |
| Pronóstico leído hace más de 24 h, ilegible, sin ese día o playa sin localidad | La tarjeta no muestra pronóstico |

### Publicación

- Añadir `https://www.senamhi.gob.pe` a `connect-src` en las dos líneas de CSP de las configuraciones de nginx del
  repositorio. En la VPS hay que aplicarlo a mano sobre la configuración activa (la que tiene el HTTPS de certbot), con
  `sudo`. **Se consulta antes**, igual que el despliegue.
- La CSP debe estar activa antes de publicar el código; si no, la app dirá que no pudo comprobar los avisos.
- El service worker sube de versión e incluye los módulos nuevos. No intercepta SENAMHI, que es otro origen.
- Actualizar el README: fuentes nuevas y límites (sin avisos por playa; pronóstico por localidad).

**Privacidad:** al consultar desde el celular, SENAMHI recibe la IP del usuario y las localidades que consulta.

## Pruebas

Con copias reales recortadas en `tests/fixtures/`:

- Lista de avisos: filtro por estado y día (incluidos los extremos), temperatura nocturna oculta, sierra y selva ocultas,
  "Costa y sierra" y "Lluvia en Tumbes y Piura" visibles, y fallo si falta o está vacía `AVMET_FILAS`.
- Pronóstico: 3 días, tildes, título que no corresponde y día que no está.
- Antigüedad: límites de 3 h y 24 h.
- Cada playa tiene la localidad de la tabla o ninguna.
- El semáforo no cambia con avisos activos.

Antes de dar por terminado: probar la app en el navegador y, ya publicada, en un celular con datos móviles.

## Queda a criterio de quien programa

Nombres de módulos y funciones, forma de los datos guardados, ubicación exacta de la sección de avisos y estilo visual
dentro del tema actual.

## Para después (no se construye ahora)

- **Avisos por playa**, con un equipo en Perú o acceso para la VPS. Mapa: WFS
  `https://idesep.senamhi.gob.pe/geoserver/g_aviso/ows`, capa `g_aviso:view_aviso`,
  `viewparams=qry:<número>_<día>_<año>`. Con `cql_filter=cod_even<>13 AND DWITHIN(geom,POINT(<lon> <lat>),1000,meters)`
  y `propertyName=nro_aviso,nivel,fech_ini,fech_fin` responde unos 200 bytes por playa en vez de ~2,3 MB. "Nivel 1" es
  sin aviso. El margen de 1 km hace falta: con el aviso 492, Yuyos quedaba a unos 100 m del polígono.
- **Temperatura en la orilla de IMARPE**, previo permiso o servicio de datos. Boletín:
  `https://siofen-admin.imarpe.gob.pe/img/productoArchivo/BDO/AAAA/BOL_IMARPE_BDO_AAAA-MM-DD.pdf`, "Tabla 1", legible
  con `pdftotext -layout`. Mientras tanto sigue NOAA OISST. El satélite MUR de 1 km no mejoró el promedio frente a 6
  estaciones en 12 días (error medio cercano a 1,2 °C en ambos).
