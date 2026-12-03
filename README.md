# Boletín Olas

Semáforo de mar y viento para deportes acuáticos en el Perú. Cada persona elige su deporte y sus playas de un catálogo del
litoral peruano.

- **Qué hace:** lee el aviso de oleaje y los boletines de sismo/tsunami del DHN (job diario) y lee oleaje y viento por playa de la copia que la VPS consulta a Open-Meteo cada 3 h. Muestra un semáforo por playa y por hora (06–19 h). Además, el celular lee directamente de SENAMHI el pronóstico del día por localidad y los avisos relacionados con la costa. Cada tarjeta de playa trae arriba su "Clima del día", cerrado por defecto: pronóstico, temperatura, UV, niebla, sensación, lluvia y los avisos de SENAMHI de su zona; al abrirlo, el detalle hora a hora. Además de "Comparte el día", cada tarjeta permite compartir esa playa (imagen vertical y mensaje de WhatsApp).
- **Diseño:** `docs/superpowers/specs/2026-10-09-boletin-olas-design.md` y, para los deportes,
  `docs/superpowers/specs/2026-11-29-multideporte-design.md`
- **Umbrales por deporte:** `site/js/sports.js`. **Lo común** (ventana, DHN, exposición de la ola, grifos):
  `site/config.json` (sus umbrales del semáforo solo quedan para la versión anterior en la caché de un celular).
- **Playas:** `site/playas.json` (catálogo y zonas de temperatura del mar).

## Deportes

| Pestaña | Enlace | Qué mira |
|---|---|---|
| Paddle/kayak (por defecto) | `/#sup` | ola, periodo, viento, ráfagas |
| Surf | `/#surf` | ola entre 1 y 2,5 m, periodo pico, viento flojo o de tierra |
| Viento (kite, windsurf, wing) | `/#viento` | viento de 14 a 25 nudos, ráfagas, nunca de tierra |
| Buceo, snorkel y pesca | `/#buceo` | ola baja, cercanía a la marea baja, viento |
| Nado en mar abierto | `/#nado` | ola, periodo, viento, ráfagas |

El tsunami y el aviso del DHN valen para todos. La última pestaña usada queda guardada en el navegador.

**Límites conocidos:**
- Los umbrales marcados `// propuesto: calibrar` en `sports.js` no se han probado en el agua.
- Surf, Viento y Buceo usan la ola y el viento del modelo sin los factores de la zona de remo (solo la orientación).
- La ola es de mar afuera, no la altura de la rompiente. La marea es de modelo.
- No hay datos de visibilidad en el agua, corrientes ni calidad sanitaria. La visibilidad en el aire (niebla), el UV y la sensación térmica son de modelo y no cambian el semáforo.
- En "Clima del día" los avisos se filtran por la zona (norte, centro, sur) que nombra su título, no por su mapa; ante la duda se muestran.
- Los avisos de SENAMHI son generales: no se sabe qué playas cubren, el nivel es el máximo de todo el aviso y no cambian el semáforo.
- El pronóstico de SENAMHI es por localidad (campo `localidadSenamhi` en `site/playas.json`; algunas playas no tienen). No son APIs documentadas: pueden cambiar sin aviso.
- Como cada celular consulta a SENAMHI, esa institución recibe la IP del usuario y las localidades consultadas.
- "De tierra" depende de la orientación de la playa, estimada en las no verificadas.
- Algunas playas no tienen periodo pico (ECMWF); surf usa ahí el promedio y lo avisa.

## Catálogo y "Mis playas"

- Cada deporte tiene su propia lista. Quien no ha elegido ve las sugeridas en Lima y Callao para ese deporte
  (campo `playas` en `site/js/sports.js`; Paddle conserva las 4 de siempre).
- En cada deporte se eligen hasta 6 playas (por nombre, región o "Cerca de mí"). Quedan en su navegador; su ubicación no se
  guarda ni se envía.
- **Agregar una playa:** añádela en `site/playas.json` (de norte a sur) con `id` nuevo, `region`, coordenadas en la
  orilla, `orientacion` (grados hacia donde mira el mar), `zonaTemp` y `verificada: false`. Si queda al norte de
  -3,57 o al sur de -18,0 de latitud, pon `latTramo` con ese límite. Luego `npm test` y
  `node scripts/verificar-catalogo.mjs`.
- **Verificarla:** cuando alguien que rema ahí confirme ubicación y orientación, cambia a `verificada: true`. La
  orientación inicial se calculó con la línea de costa y puede diferir varias decenas de grados de la zona de remo.
- Las playas sin `factorOla` usan la ola completa del modelo ("Sin calibrar") hasta tener 3 salidas.
- Ubicaciones: © colaboradores de OpenStreetMap (ODbL).

## Calibración con tus salidas

El modelo da la ola de mar abierto; en la zona tranquila donde remas suele ser mucho menor. Yuyos, La Punta,
Punta Hermosa y San Bartolo traen un `factorOla` de 0,31 en el catálogo; las demás no tienen factor.

**Excepción, Yuyos:** la zona de paddle está junto a un espigón y usa `factorOlaDhn`, un factor según el oleaje
del DHN: normal 0,34, leve 0,58, medio y alto 0,73. Con el DHN al día y sin aviso vigente se toma como normal;
si faltan datos, están desactualizados o no se pudo leer el aviso, 0,73. Ahí los registros de olas no cambian el
factor (los de viento sí). Sale de alturas observadas a ojo, no de mediciones.

1. Al volver de remar, abre la tarjeta de la playa (pestaña **Hoy**) y marca cómo estaba el mar (Plano, Olitas, Con olas, No se podía remar) **y el viento** (Calmo, Moderado, Fuerte, Muy fuerte).
2. Con 3 o más salidas en una playa, la app calcula sus factores de ola y de viento (mediana de lo que viste / lo que decía el modelo) y los usa en lugar de los del catálogo. El factor de viento corrige también las ráfagas. La tarjeta dice cuáles está usando y la tabla muestra, en gris, el valor original del modelo.
3. Las salidas se guardan en el navegador. **Exporta** de vez en cuando (panel "Tus salidas") e **importa** el archivo en otro navegador o celular.

`npm run valores` imprime la ola, el periodo y el viento del modelo por playa para comparar a mano.

## Comandos

| Comando | Qué hace |
|---|---|
| `npm run hoy` | **Un solo paso antes de salir:** lee el DHN, arma el sitio, lo sirve y abre el navegador (Ctrl+C para cerrar). Los datos del servidor se piden a la VPS |
| `npm run probar` | Prueba solo local: genera los datos en tu PC y sirve en http://localhost:8080 sin llamar a la VPS |
| `npm test` | Pruebas (parsers sobre HTML real del DHN, scorer, Open-Meteo) |
| `npm run dhn` | Lee el DHN y escribe `data/dhn.json` |
| `npm run mar` | Consulta Open-Meteo y escribe `data/mar/<playa>.json` (solo si la copia tiene casi 3 h) |
| `npm run build` | Arma `_site/` (sitio + `dhn.json`) |
| `npm run serve` | Sirve `_site/` en http://localhost:8080 |
| `npm run valores` | Imprime ola/periodo/viento de hoy por playa, para calibrar |

## Dónde corre

- **Producción: la VPS, en https://olas.veripago.pe.** n8n lanza cada hora `deploy/vps/actualizar.sh` (lee el DHN y arma
  el sitio) y nginx sirve la carpeta estática. Instalación, operación y cómo actualizar el código:
  [`deploy/vps/README.md`](deploy/vps/README.md). Los datos (`data/`) **no se versionan**: viven en cada servidor.
- **En tu PC:** `npm run hoy`.
- **GitHub Pages (opcional):** el workflow `Publicar` ya no se programa ni commitea nada; solo corre a mano (**Actions →
  Publicar → Run workflow**) y requiere **Settings → Pages → Source: GitHub Actions**. No lo actives si no lo necesitas:
  la página publicada ahí solo se actualizaría cuando lo lances tú.

## Importante

Es una ayuda para decidir, no un permiso de seguridad. Los datos de oleaje son de modelo (no medidos en la orilla). Antes de salir revisa dhn.mil.pe o la app MGP Tsunamis; manda lo que veas en la orilla y cualquier cierre de puerto.
