# Boletín Olas multideporte: plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pestañas por deporte (SUP/Kayak, Surf, Viento, Buceo, Nado), cada una con su semáforo, sin cambiar el de SUP.

**Architecture:** Los perfiles viven en `site/js/sports.js`. `score.js` evalúa cada hora con el perfil que recibe (SUP si no recibe ninguno). `app.js` solo elige el perfil y adapta la presentación; la elección sale del hash o del navegador.

**Tech Stack:** JavaScript ES modules sin dependencias, `node --test` (Node ≥ 22), Open-Meteo.

**Spec:** `docs/superpowers/specs/2026-11-29-multideporte-design.md` (las tablas de umbrales de la spec mandan).

## Global Constraints

- Sin dependencias nuevas. Sin estilos en línea (CSP). Texto remoto solo con `textContent`.
- SUP es el deporte por defecto y su resultado no cambia. No se editan resultados esperados de pruebas existentes.
- Los perfiles usan `<=` / `>=` como indica cada tabla; 1 nudo = 1,852 km/h. Para comparar en nudos: `Math.round(kmh / 1.852 * 10) / 10`.
- `config.json` conserva `umbrales` y `playas` (versión anterior en caché).
- `sw.js`: `VERSION = 'olas-v14'`, y `./js/sports.js` y `./js/deporte.js` en `APP`.
- **Sin commits, push ni despliegue** hasta que el usuario lo pida: todo queda en el árbol de trabajo para revisar con `git diff`.

## Review Focus

1. Celular con la versión anterior en caché, o `index.html` viejo con `app.js` nuevo: la página arranca.
2. Enlace con hash desconocido o `#top` (lo usa la barra de marca): no cambia el deporte ni se guarda.
3. La consulta del período pico falla, tarda o llega incompleta: las demás pestañas no se afectan y Surf usa el promedio avisando.
4. Playa sin `orientacion` (catálogo guardado antiguo): se usa el rango global de terral, sin romperse.
5. `localStorage` bloqueado: las pestañas funcionan.

---

### Task 1: Foto del semáforo de SUP actual

**Files:** Create `tests/sup-igual.test.js`, `tests/fixtures/sup-antes.json`

**Interfaces:** Produces la referencia que las tareas 2 y 3 no pueden romper.

- [ ] **Step 1:** En la prueba, definir `escenarios()`: las playas `yuyos`, `la-punta`, `punta-hermosa`, `san-bartolo` y `mancora` × avisos (`null` y el de `tests/fixtures/avisos-oleaje.html`) × `tsunamiAlerta` (false, true), con horas 6–18 que recorren, de forma determinista, `hs` {null, 0.3, 0.8, 0.81, 1.5, 3, 4.5}, `tp` {8, 13, 15}, `vientoKmh` {5, 9, 15, 16, 26}, `dirViento` {45, 200}, `rafagaKmh` {null, 25, 33, 41}, `dirOla` {200, 20}. Incluir un escenario en calma que dé bloque verde.
- [ ] **Step 2:** `resumen(r)` devuelve `{color, bloque, estado, motivo, causa, grado, notas, hsMedia, factorOla, factorViento, limitante: r.limitante && {factor, color}, horas: [{color, nivelDhn, dato, razones: [{factor, color, texto}]}]}`.
- [ ] **Step 3:** Generar `sup-antes.json` con el `score.js` **sin modificar** (script temporal en la carpeta scratchpad) y añadir la prueba `SUP: mismo resultado que antes del multideporte` con `assert.deepEqual(escenarios().map(resumen), antes)`.
- [ ] **Step 4:** `npm test` → todo pasa (265).

### Task 2: Perfiles y evaluación por deporte

**Files:** Create `site/js/sports.js`, `tests/deportes.test.js`. Modify `site/js/score.js`.

**Interfaces — Produces:**
- `sports.js`: `KN = 1.852`; `aNudos(kmh)`; `IDS = ['sup','surf','viento','buceo','nado']`; `POR_DEFECTO = 'sup'`; `DEPORTES[id] = {id, etiqueta, unidad: 'kmh'|'kn', factoresZona, escalaMar, registro, reglas: {ola: 'calma'|'rango'|'maxima'|null, viento: 'terral'|'offshore'|'rango', rafagas: 'limite'|'proporcion'|null, marea: boolean}, umbrales, avisos: string[], textos}`.
  - `textos = {nombre, si, conCuidado, no, puede, ventana, grupo}`; SUP conserva las frases actuales (`'sí\nse rema'`, `'se rema\ncon cuidado'`, `'no\nconviene remar'`, `'se puede remar'`, `'de remo'`, `'grupo de remo'`).
  - `sup.umbrales` = `altura`, `periodo`, `viento`, `rafagas`, `terral` copiados de `config.json`.
  - `avisos`: Buceo `['No hay datos de visibilidad ni de corrientes.', 'La marea es de modelo: aproximada.']`; Nado `['No hay datos de corrientes ni de calidad sanitaria del agua.']`; los demás `[]`.
- `score.js`:
  - `evaluarHora(dato, ctx)`: `ctx.perfil = DEPORTES.sup` por defecto; `ctx.mareas` opcional.
  - `evaluarPlayaDia({..., perfil = DEPORTES.sup, mareas})`: usa `u = {...config.umbrales, ...perfil.umbrales}`.
  - Cada razón añade `corto` (p. ej. `'Poca ola'`, `'Mucha ola'`, `'Periodo corto'`, `'Falta viento'`, `'Mucho viento'`, `'Viento de tierra'`, `'Ráfagas fuertes'`, `'Lejos de marea baja'`, `'Aviso DHN'`, `'Tsunami'`, `'Sin datos'`); `limitante = {factor, color, corto} | null`.
  - `describirSinBloque(grado, limitante)`: con `grado === null` y limitante devuelve `{color: limitante.color, titulo: limitante.corto, chip: limitante.corto}`.
  - Las funciones exportadas actuales conservan firma y comportamiento.

**Comportamiento fijado por la spec:** con `factoresZona: false`, `factorOla` y `factorViento` valen 1 e ignoran `factorOlaDhn`; la exposición se aplica siempre. Con `escalaMar: false`, `grado` es null, `causa` es el texto de la razón limitante y el limitante prioriza tsunami, luego DHN fuerte, luego el más frecuente. `estadoDia` de tipo `ninguna` sin grado toma la playa de mejor color que tenga limitante. "Dato que falta" solo cuenta para los factores que el perfil usa. Razones de viento en nudos cuando `unidad: 'kn'`.

- [ ] **Step 1:** Escribir `tests/deportes.test.js`. Helper `h(deporte, dato, extra)` = color de `evaluarHora` con `nivelDhn:'normal', estado:'ok', orientacion:240` (de tierra: viento desde 60°; desde el mar: 240°). Pruebas con nombre y casos (entrada → color):
  - `surf: ola` — 0.69 rojo, 0.7 amarillo, 0.99 amarillo, 1.0 verde, 2.5 verde, 2.51 amarillo, 3.0 amarillo, 3.01 rojo.
  - `surf: periodo pico` — tpPico 12.1 verde; 12 amarillo; 6 amarillo; sin tpPico con tp 13 verde y texto que contiene `promedio`.
  - `surf: viento` (nudos × 1.852) — de tierra: 15 verde, 16 amarillo, 20 amarillo, 21 rojo; otro: 8 verde, 9 amarillo, 15 amarillo, 16 rojo; ráfaga 90 km/h no cambia el color.
  - `viento: rango` — 9.9 rojo, 10 amarillo, 13.9 amarillo, 14 verde, 25 verde, 25.1 amarillo, 30 amarillo, 30.1 rojo; de tierra con 18 rojo.
  - `viento: ráfagas` — con 20 kn: ráfaga 34 verde (1.7), 35 amarillo, 40 amarillo, 40.1 rojo; con 25 kn: 35 verde, 36 amarillo, 40 amarillo, 41 rojo; sin ráfaga (null) amarillo. Ola y tp ausentes no cambian el color.
  - `buceo: ola` — 0.99 verde, 1.0 amarillo, 1.5 amarillo, 1.51 rojo.
  - `buceo: marea` — bajamar a las 10: horas 8 y 12 verde, 7 y 13 amarillo; `mareas: []` amarillo; dos bajamares cuentan ambas.
  - `buceo: viento` — 12 kn verde, 13 amarillo, 18 amarillo, 19 rojo; de tierra 8 verde, 9 amarillo, 13 rojo.
  - `nado` — ola 0.8 verde, 0.9 amarillo, 1.01 rojo; viento 18.5 km/h verde, 19 amarillo, 27.7 amarillo, 28 rojo; de tierra 8 verde, 9 amarillo, 16 rojo (km/h).
  - `seguridad común` — para cada id de `IDS`, con un dato ideal del deporte: base verde; `tsunamiAlerta` rojo; `nivelDhn` `'fuerte'` rojo y `'moderado'` amarillo; `estado: 'ausente'` amarillo.
  - `factores de la zona` — con `evaluarPlayaDia` sobre Punta Hermosa con `factorViento: 0.5` y ola de frente de 2 m: sup y nado `hs` 0.62 y viento a la mitad; surf, viento y buceo `hs` 2 y viento sin cambio. En Yuyos, surf ignora `factorOlaDhn`.
  - `sin bloque: otros deportes nombran el factor` — surf con 0.4 m todo el día: `grado` null y `describirSinBloque(...).titulo === 'Poca ola'`; con tsunami `'Tsunami'`.
  - `playa sin orientación no falla` — para cada id, `evaluarHora` sin `orientacion` devuelve un color (Review Focus 4).
- [ ] **Step 2:** `node --test tests/deportes.test.js` → falla porque no existe `sports.js`.
- [ ] **Step 3:** Crear `sports.js` (umbrales en la unidad de la tabla de la spec: los de Surf y Viento en nudos; SUP, Nado y Buceo en km/h con la forma de `colorViento`: nado `viento {verde 18.5, amarillo 27.78}`, `terral {verde 8, amarillo 15}`; buceo `viento {verde 22.23, amarillo 33.34}`, `terral {verde 14.82, amarillo 22.23}`; `terral.semiancho 70` y `dirDesde 20`/`dirHasta 160` en todos), cada valor propuesto comentado con `// propuesto: calibrar`. Modificar `score.js`.
- [ ] **Step 4:** `npm test` → todo pasa, incluida `sup-igual` y sin cambios en pruebas anteriores.

### Task 3: Período pico

**Files:** Modify `site/js/mar.js`; Test `tests/mar.test.js` (solo añadir).

**Interfaces — Produces:** `urlPico(playas)` (`models=ecmwf_wam025&hourly=wave_peak_period` + `COMUN`); `cargarPeriodoPico(playas, fetchFn = fetch, timeoutMs = 8000) -> Promise<Array<Record<horaISO, number>>>` en el orden de `playas`; `unirPico(horas, pico) -> horas` (copia con `tpPico`, null si falta; con `pico` undefined devuelve todas con null).

- [ ] **Step 1:** Pruebas: `urlPico` contiene `models=ecmwf_wam025` y las coordenadas separadas por coma; respuesta de una sola playa (objeto, no lista) funciona; valores null se omiten; respuesta no `ok` o con distinto número de lugares rechaza; `unirPico` no muta la entrada (Review Focus 3).
- [ ] **Step 2:** `node --test tests/mar.test.js` → fallan las nuevas.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** `npm test` → pasa.

### Task 4: Elección de deporte

**Files:** Create `site/js/deporte.js`, `tests/deporte.test.js`.

**Interfaces — Produces:** `deporteDeHash(hash) -> id | null`; `elegirDeporte(hash, guardado) -> id` (hash válido, si no guardado válido, si no `'sup'`); `leerDeporte(storage) -> id | null`; `guardarDeporte(storage, id) -> boolean`. Clave `boletin-olas:deporte:v1`.

- [ ] **Step 1:** Pruebas: `#surf` → surf; `#SURF`, `#top`, `#x`, `''`, `#__proto__` → `deporteDeHash` null; `elegirDeporte('#top','viento') === 'viento'`; `elegirDeporte('', 'basura') === 'sup'`; storage undefined o que lanza: leer null, guardar false (Review Focus 2 y 5).
- [ ] **Step 2:** `node --test tests/deporte.test.js` → falla.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** → pasa.

### Task 5: Pantalla

**Files:** Modify `site/js/app.js`, `site/js/compartir.js`, `site/style.css`, `site/sw.js`; Create `tests/pantalla.test.js`; añadir caso en `tests/compartir.test.js`.

**Interfaces — Consumes:** tareas 2–4. **Produces:** `estado.deporte`; `datos.deporte` (etiqueta, ausente en SUP) para `compartir.js`.

- [ ] **Step 1:** Pruebas: `textoResumen` sin `deporte` igual que hoy; con `deporte: 'Surf'` empieza con `Boletín Olas · Surf, `. En `pantalla.test.js` (sobre el texto fuente, como `barra-marca.test.js`): `sw.js` tiene `olas-v14`, `'./js/sports.js'`, `'./js/deporte.js'`; `app.js` pasa `perfil` a `evaluarPlayaDia`, escucha `hashchange` y llama a `cargarPeriodoPico`; `style.css` tiene `.deportes button` con `min-height: 44px`.
- [ ] **Step 2:** `npm test` → fallan las nuevas.
- [ ] **Step 3: Pestañas y datos.** `nav.deportes` (`aria-label="Deporte"`, botones con `aria-pressed` y `data-foco="deporte-<id>"`) justo encima de `pestanas()`. Al tocar: `history.replaceState(null, '', '#<id>')`, guardar, `pintar()`. `hashchange` solo actúa si `deporteDeHash` no es null. El período pico se pide en paralelo con `conCache` (clave `pico:<coords>`, que `podarCache` no debe borrar), con fallo silencioso, y se une con `unirPico`.
- [ ] **Step 4: Contenido por perfil.**
  - Textos de `perfil.textos` en titular, mensaje sin horas y sin bloque, subtítulo e imagen de "Comparte el día"; `perfil.avisos` bajo las pestañas de día.
  - Velocidades en la unidad del perfil (cifras, tabla, barras, imagen).
  - Cifras de la ficha: SUP y Nado como hoy; Surf ola, período, viento (etiqueta "de tierra" si aplica); Viento viento, ráfaga, dirección (punto cardinal); Buceo ola, viento, horas de bajamar. Fuera de SUP, el color de cifras y barras sale de las razones de la hora; sin fila de olas en Viento.
  - `notaFactor` y `notaViento` solo con `factoresZona`; `bloqueRegistro` solo con `registro` (el panel "Tus salidas" también); la tarjeta de Nado reutiliza las notas pero invita a registrar desde SUP.
  - `mareas` se calcula antes de evaluar y se pasa a `evaluarPlayaDia`.
  - Aviso de playa sin verificar: `Ubicación y orientación sin verificar en la zona`, añadiendo `: "de tierra" puede estar mal` si `verificada` es falso. "Sin calibrar" solo con `factoresZona`.
- [ ] **Step 5:** Estilos de `.deportes` para los dos temas (cinco botones en 360 px sin desborde, 44 px). Actualizar `sw.js`.
- [ ] **Step 6:** `npm test` → pasa.

### Task 6: Portada y documentación

**Files:** Modify `site/index.html`, `site/manifest.json`, `package.json`, `README.md`; añadir caso en `tests/pantalla.test.js`.

- [ ] **Step 1:** Prueba: `<title>Boletín Olas · Mar y viento para deportes acuáticos en Perú</title>`; `<p>Mar y viento para tu deporte · Perú</p>`; la descripción exacta de la spec en `index.html`, `manifest.json` y `package.json`.
- [ ] **Step 2:** → falla.
- [ ] **Step 3:** Cambiar los textos; en el README, describir los deportes, `sports.js` y los límites conocidos.
- [ ] **Step 4:** `npm test` → pasa.

### Task 7: Prueba en el navegador y entrega

- [ ] **Step 1:** `npm run build` y `node scripts/serve.mjs 8080` en segundo plano.
- [ ] **Step 2:** En el navegador, a 360 px de ancho: las cinco pestañas se ven; cada una pinta sin errores de consola; `/#surf` abre Surf; recargar sin hash recuerda la última; SUP muestra los mismos colores que producción; la barra de marca (`#top`) no cambia de pestaña (Review Focus 2).
- [ ] **Step 3:** Review Focus 1: comprobar que `app.js` nuevo arranca con el `index.html` anterior (`git show HEAD:site/index.html` copiado sobre `_site/index.html`), y reconstruir después.
- [ ] **Step 4:** Entregar al usuario: `git status`, `git diff --stat`, el diff, y los pasos de prueba. No desplegar.
