# SENAMHI desde el celular: plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** mostrar en cada playa el pronóstico de SENAMHI de su localidad y, en una sección general, los avisos de SENAMHI relacionados con la costa.

**Architecture:** el navegador consulta `www.senamhi.gob.pe` directamente, después de pintar la pantalla. `site/js/senamhi.js` tiene las funciones puras (leer HTML y decidir qué se muestra), `site/js/senamhi-cargar.js` la red y la caché, y `site/js/app.js` solo las conecta y pinta. La VPS no interviene.

**Tech Stack:** JavaScript con módulos ES, sin dependencias; pruebas con `node --test` (Node 22). En Node no hay `DOMParser`: el HTML se lee como texto.

**Spec:** [docs/superpowers/specs/2026-12-01-senamhi-imarpe-design.md](../specs/2026-12-01-senamhi-imarpe-design.md). La sección "Para después" no se construye.

## Global Constraints

- Sin dependencias de npm.
- Todo texto de SENAMHI llega a la pantalla con `textContent` (la función `el` de `app.js`). Su HTML no se inserta ni se ejecuta. Los enlaces son constantes de la app.
- SENAMHI nunca entra en el `Promise.all` de `iniciar`. Plazo por consulta: 20 s. Sin cookies ni `referrer`.
- Caché: 30 min, solo lo extraído. Avisos: valen 3 h desde su lectura. Pronóstico: 24 h.
- Los avisos no cambian el semáforo, la imagen ni el texto de "Comparte el día", y su sección no usa fondo ni franja con color de nivel o de semáforo.
- El CSP no permite el atributo `style`.
- Línea base: `npm test` pasa 347 de 347.
- Git: trabajar en la rama `feat/senamhi-celular`. Hacer los commits de este plan requiere que el usuario lo haya autorizado al aprobar la ejecución; sin eso, se omiten esos pasos. Sin `push`, sin cambios en la VPS y sin despliegue (ver "Publicación").

## Review Focus

1. La pestaña queda abierta horas: los avisos se vuelven a leer, y si no se puede, pasan a "No pude comprobar" a las 3 h (tareas 1 y 3).
2. SENAMHI responde 200 con una página de mantenimiento o de verificación: cuenta como fallo, nunca como "sin avisos", y no pisa la lectura buena guardada (tarea 2).
3. Almacenamiento bloqueado (modo privado): se consulta y se muestra igual, sin romper la pantalla (tarea 2).
4. Se cambia de deporte o de playas con una consulta en curso: una respuesta vieja no pisa la nueva, y cada pronóstico se une a su playa por código de localidad, no por posición (tarea 3).
5. Cambio de mes o de año: el día se reconoce por nombre y número, y una página atrasada no se toma como la de hoy (tarea 1).

---

## Archivos

| Archivo | Responsabilidad |
|---|---|
| `site/js/senamhi.js` (nuevo) | Funciones puras: leer lista y pronóstico, filtrar, decidir qué se ve |
| `site/js/senamhi-cargar.js` (nuevo) | Pedir a SENAMHI con caché |
| `site/playas.json` | Lista de localidades y localidad de cada playa |
| `site/js/app.js`, `site/style.css` | Conectar y pintar |
| `site/sw.js`, `deploy/vps/nginx-*.conf`, `README.md` | Publicación y documentación |
| `tests/senamhi.test.js`, `tests/senamhi-cargar.test.js` (nuevos), `tests/fixtures/senamhi-*.html` | Pruebas |

---

### Task 1: Leer SENAMHI y decidir qué se ve

**Files:**
- Create: `site/js/senamhi.js`, `tests/senamhi.test.js`, `tests/fixtures/senamhi-avisos.html`, `tests/fixtures/senamhi-pronostico.html`

**Interfaces:**
- Consumes: `normalizar(texto)` de `site/js/catalogo.js` (minúsculas, sin tildes).
- Produces:
  - `URL_AVISOS = 'https://www.senamhi.gob.pe/servicios/?p=aviso-meteorologico'`
  - `urlPronostico({ id, dp }) -> 'https://www.senamhi.gob.pe/?p=pronostico-detalle&dp=<dp>&localidad=<id>'`
  - `HORAS_MAX_AVISOS = 3`, `HORAS_MAX_PRONOSTICO = 24`
  - `Aviso = { numero: number, titulo: string, emision: string, inicio: string, fin: string, nivel: 'amarillo'|'naranja'|'rojo'|null }` (fechas `AAAA-MM-DD`; nivel 2, 3 y 4)
  - `leerListaAvisos(html) -> Aviso[]` — solo estados `v` y `e`
  - `avisosDelDia(avisos, fecha) -> Aviso[]`
  - `DiaPronostico = { semana: string, dia: number, max: number, min: number, texto: string }` (`semana` normalizada: `'miercoles'`)
  - `leerPronostico(html, localidad /* { nombre } */) -> DiaPronostico[]`
  - `Lectura<T> = { datos: T, t: number }`; `undefined` = consultando por primera vez; `null` = falló y no hay guardada
  - `vistaAvisos(lectura, fecha, ahoraMs) -> { tipo: 'nada' } | { tipo: 'sin-comprobar' } | { tipo: 'lista', avisos: Aviso[], leidoEn: number }`
  - `pronosticoDelDia(lectura, fecha, ahoraMs) -> DiaPronostico | null`

- [ ] **Step 1: Crear los fixtures**

`tests/fixtures/senamhi-avisos.html` (filas reales del 2026-12-01):

```html
<table id="table_id"><thead><tr><th>Aviso</th></tr></thead><tbody></tbody></table>
<script type="text/javascript">
    var AVMET_FILAS = [["e","29425",2026,"INCREMENTO DE TEMPERATURA DIURNA EN LA COSTA Y SIERRA (EXTENSIÓN DEL AVISO 488)",494,"2026-11-30","2026-12-03","2026-12-06",96,4],["v","29424",2026,"LLOVIZNA EN LA COSTA SUR (EXTENSIÓN DEL AVISO 487)",493,"2026-11-30","2026-12-01","2026-12-02",48,3],["v","29423",2026,"INCREMENTO DE VIENTO EN LA COSTA CENTRO Y SUR",492,"2026-11-29","2026-12-01","2026-12-02",48,2],["v","29422",2026,"LLUVIA EN LA SELVA",491,"2026-11-29","2026-12-01","2026-12-02",48,3],["v","29421",2026,"PRECIPITACIONES EN LA COSTA NORTE Y SIERRA",490,"2026-11-28","2026-11-30","2026-12-02",72,4],["v","29407",2026,"INCREMENTO DE TEMPERATURA NOCTURNA EN LA COSTA Y SIERRA",489,"2026-11-27","2026-11-29","2026-12-02",96,4],["v","29406",2026,"INCREMENTO DE TEMPERATURA DIURNA EN LA COSTA Y SIERRA",488,"2026-11-27","2026-11-29","2026-12-02",86,4],["","29405",2026,"LLOVIZNA EN LA COSTA SUR",487,"2026-11-26","2026-11-28","2026-11-30",72,4]];
    var AVMET_NIVELES = {};
</script>
```

`tests/fixtures/senamhi-pronostico.html`: recorte real de Lima Oeste, con esta estructura para los tres días. Datos: `Martes 01:` 29/25, `Mi&eacute;rcoles 02:` 30/25, `Jueves 03:` 30/25.

```html
<h2 class="subtit-interior">Pron&oacute;stico del tiempo
    para LIMA OESTE / CALLAO (Lima)</h2>
<article class="col-lg-12 prono-detalle-hor">
  <div class="row">
    <div class="col-lg-4 col-md-4"><div class="bg-gris" style="min-height: 250px;">
      <p style="text-align: center;">
        <strong>Martes 01:</strong>
      </p>
      <h4 title="maxima" style="text-align: center">
        <span class="text-temp-detalle text-max">29&deg;C</span> /
        <span class=" text-temp-detalle text-min">25&deg;C</span>
      </h4>
      <p class="desc">Cielo cubierto en las primeras horas de la mañana con tendencia a cielo con nubes dispersas hacia el mediodía , por la tarde cielo nublado.</p>
    </div></div>
    <!-- Miércoles 02: "Cielo nublado en las primeras horas de la mañana variando a cielo con nubes dispersas hacia el mediodía , por la tarde con tendencia a cielo nublado." -->
    <!-- Jueves 03: "Cielo nublado en las primeras horas de la mañana variando a cielo con nubes dispersas durante el día." -->
  </div>
</article>
<h2 class="subtit-interior">Informaci&oacute;n tur&iacute;stica</h2>
```

Los dos comentarios se reemplazan por bloques `div` iguales al primero, con sus datos.

- [ ] **Step 2: Escribir las pruebas que fallan** en `tests/senamhi.test.js` (`AVISOS` y `PRONO` son los fixtures leídos como UTF-8; `LIMA = { id: '0001', dp: '15', nombre: 'Lima Oeste / Callao' }`; `H = 3600_000`; `T = Date.parse('2026-12-01T12:00:00-05:00')`)

```js
const numeros = (fecha) => avisosDelDia(leerListaAvisos(AVISOS), fecha).map((a) => a.numero);

test('lista: solo vigentes y emitidos, con nivel en palabras', () => {
  const lista = leerListaAvisos(AVISOS);
  assert.deepEqual(lista.map((a) => a.numero), [494, 493, 492, 491, 490, 489, 488]);
  assert.deepEqual(lista[2], { numero: 492, titulo: 'INCREMENTO DE VIENTO EN LA COSTA CENTRO Y SUR', emision: '2026-11-29', inicio: '2026-12-01', fin: '2026-12-02', nivel: 'amarillo' });
});

test('lista: una página sin la lista, vacía o con filas rotas es un fallo, no "sin avisos"', () => {
  for (const html of ['<h1>Página en mantenimiento</h1>', 'var AVMET_FILAS = [];', 'var AVMET_FILAS = [["v","1",2026]];', 'var AVMET_FILAS = [["v",']) {
    assert.throws(() => leerListaAvisos(html), html);
  }
});

test('avisos del día: extremos incluidos, sin nocturna ni solo selva', () => {
  assert.deepEqual(numeros('2026-12-01'), [493, 492, 490, 488]);
  assert.deepEqual(numeros('2026-12-02'), [493, 492, 490, 488]);
  assert.deepEqual(numeros('2026-12-03'), [494]);
  assert.deepEqual(numeros('2026-12-07'), []);
});

test('avisos del día: ante la duda se muestra; sierra, selva y friaje sin costa se ocultan', () => {
  const visto = (titulo) => avisosDelDia([{ numero: 1, titulo, inicio: '2026-12-01', fin: '2026-12-01' }], '2026-12-01').length;
  for (const t of ['LLUVIA EN TUMBES Y PIURA', 'PRECIPITACIONES EN LA COSTA Y SIERRA', 'VIENTO EN EL LITORAL Y LA SELVA', 'INCREMENTO DE VIENTO']) assert.equal(visto(t), 1, t);
  for (const t of ['LLUVIA EN LA SELVA', 'NEVADAS EN LA SIERRA', 'DECIMO QUINTO FRIAJE', 'DESCENSO DE TEMPERATURA NOCTURNA EN LA SIERRA', 'INCREMENTO DE TEMPERATURA NOCTURNA EN LA COSTA']) assert.equal(visto(t), 0, t);
});

test('vista de avisos: 3 horas de validez', () => {
  const datos = leerListaAvisos(AVISOS);
  assert.equal(vistaAvisos(undefined, '2026-12-01', T).tipo, 'nada');
  assert.equal(vistaAvisos(null, '2026-12-01', T).tipo, 'sin-comprobar');
  assert.equal(vistaAvisos({ datos, t: T - 3 * H }, '2026-12-01', T).tipo, 'lista');
  assert.equal(vistaAvisos({ datos, t: T - 3 * H - 1 }, '2026-12-01', T).tipo, 'sin-comprobar');
  assert.equal(vistaAvisos({ datos, t: T }, '2026-12-07', T).tipo, 'nada');
  assert.equal(vistaAvisos({ datos, t: T - 4 * H }, '2026-12-07', T).tipo, 'sin-comprobar');
});

test('pronóstico: 3 días con tildes', () => {
  const dias = leerPronostico(PRONO, LIMA);
  assert.deepEqual(dias.map((d) => [d.semana, d.dia, d.max, d.min]), [['martes', 1, 29, 25], ['miercoles', 2, 30, 25], ['jueves', 3, 30, 25]]);
  assert.match(dias[0].texto, /^Cielo cubierto en las primeras horas de la mañana .* cielo nublado\.$/);
});

test('pronóstico: otra localidad o una página sin días es un fallo', () => {
  assert.throws(() => leerPronostico(PRONO, { nombre: 'Ilo' }));
  assert.throws(() => leerPronostico('<h1>Verifica que no eres un robot</h1>', LIMA));
});

test('pronóstico del día: por nombre y número, 24 horas de validez', () => {
  const lectura = { datos: leerPronostico(PRONO, LIMA), t: T };
  assert.equal(pronosticoDelDia(lectura, '2026-12-02', T).max, 30);
  assert.equal(pronosticoDelDia(lectura, '2026-12-04', T), null);
  assert.equal(pronosticoDelDia(lectura, '2027-01-01', T), null); // viernes 1: mismo número, otro día
  assert.equal(pronosticoDelDia(lectura, '2026-12-01', T + 24 * H).max, 29);
  assert.equal(pronosticoDelDia(lectura, '2026-12-01', T + 24 * H + 1), null);
  assert.equal(pronosticoDelDia(null, '2026-12-01', T), null);
  assert.equal(pronosticoDelDia(undefined, '2026-12-01', T), null);
});

test('pronóstico del día: cruza de año', () => {
  const lectura = { datos: [{ semana: 'viernes', dia: 1, max: 28, min: 21, texto: 'x' }], t: T };
  assert.equal(pronosticoDelDia(lectura, '2027-01-01', T).max, 28);
});
```

- [ ] **Step 3:** `node --test tests/senamhi.test.js` → FAIL: no existe `site/js/senamhi.js`.
- [ ] **Step 4: Implementar `site/js/senamhi.js`** con las firmas de arriba.
  - Lista: el JSON va desde el primer `[` tras `var AVMET_FILAS` hasta el primer `]];`, inclusive; `JSON.parse`. Lanza si falta, si no hay filas o si una fila `v`/`e` no tiene título de texto, número entero e inicio y fin con forma de fecha. Columnas: `[estado, id, año, título, número, emisión, inicio, fin, horas, nivel]`.
  - Filtro, sobre el título normalizado: fuera si contiene `temperatura nocturna`; fuera si tiene la palabra `sierra`, `selva` o `friaje` y no tiene `costa` ni `litoral`.
  - Pronóstico: el título sale de `h2` entre `para ` y el último ` (`, y debe ser igual a `localidad.nombre` una vez normalizados los dos. Los días salen del `article` con clase `prono-detalle-hor`. Decodificar entidades numéricas y las nombradas del español (vocales con tilde, `ntilde`, `uuml`, `deg`, `amp`, `quot`); no importar de `job/`, que no se publica.
- [ ] **Step 5:** `node --test tests/senamhi.test.js` → PASS.
- [ ] **Step 6: Commit** `feat: leer avisos y pronóstico de SENAMHI`

---

### Task 2: Localidades, red y caché

**Files:**
- Create: `site/js/senamhi-cargar.js`, `tests/senamhi-cargar.test.js`
- Modify: `site/playas.json`, `site/js/senamhi.js`

**Interfaces:**
- Consumes: Task 1; `conCache(almacen, clave, pedir, { forzar, ahora })` de `site/js/cache.js` (30 min; si `pedir` falla devuelve lo guardado de cualquier edad, y si no hay, lanza).
- Produces:
  - En `playas.json`: arreglo raíz `localidadesSenamhi: [{ id, dp, nombre }]` y campo opcional `localidadSenamhi: <id>` en cada playa.
  - En `senamhi.js`: `localidadesDe(playas, localidades) -> Localidad[]` (sin repetir; omite playas sin localidad).
  - `cargarAvisos(almacen, { fetchFn = fetch, forzar = false, ahora = Date.now() } = {}) -> Promise<Lectura<Aviso[]> | null>`
  - `cargarPronosticos(almacen, localidades, mismasOpciones) -> Promise<Map<string /* id */, Lectura<DiaPronostico[]> | null>>`
  - Ninguna de las dos rechaza.
  - Claves de caché: `senamhi:avisos` y `senamhi:pronostico:<id>`.

- [ ] **Step 1: Escribir las pruebas que fallan** en `tests/senamhi-cargar.test.js` (`memoria()` = almacén falso con `getItem`/`setItem` sobre un `Map`; `responde(html)` = `fetchFn` que anota `(url, opciones)` en `responde.llamadas` y devuelve `{ ok: true, text: async () => html }`)

```js
const ESPERADO = {
  '0222|24|Puerto Pizarro': ['puerto-pizarro'], '0221|24|La Cruz': ['zorritos'],
  '0243|20|El Alto': ['mancora', 'vichayito', 'los-organos', 'cabo-blanco'], '0034|20|Talara': ['lobitos'],
  '0149|20|Paita': ['colan', 'yacila'], '0004|14|Chiclayo': ['pimentel', 'santa-rosa', 'puerto-eten'],
  '0005|13|Trujillo': ['huanchaco', 'salaverry'], '0006|02|Chimbote': ['chimbote', 'vesique', 'tortugas'],
  '0258|02|Huarmey': ['tuquillo'], '0032|15|Huacho': ['vegueta', 'huacho'], '0111|15|Huaral': ['chancay'],
  '0001|15|Lima Oeste / Callao': ['ancon', 'la-punta', 'yuyos', 'pescadores-chorrillos', 'punta-hermosa', 'san-bartolo', 'santa-maria-del-mar', 'pucusana'],
  '0114|15|San Vicente de Cañete': ['cerro-azul'], '0007|11|Pisco': ['el-chaco', 'lagunillas'],
  '0171|04|Atico': ['atico'], '0169|04|Camaná': ['quilca'], '0157|04|Mollendo': ['matarani', 'mollendo'],
  '0009|18|Ilo': ['ilo'], '0217|23|La Yarada': ['vila-vila', 'boca-del-rio'],
};
const SIN_PRONOSTICO = ['punta-sal', 'pacasmayo', 'puerto-malabrigo', 'san-juan-de-marcona', 'puerto-inca'];
```

Pruebas, con estas aserciones:
- `catálogo: cada playa tiene la localidad de la tabla o ninguna`: construir desde `playas.json` el objeto `'id|dp|nombre' -> ids` y `deepEqual` con `ESPERADO`; las playas sin `localidadSenamhi` son exactamente `SIN_PRONOSTICO`.
- `localidadesDe`: para `yuyos`, `la-punta`, `punta-sal` e `ilo` devuelve los ids `['0001', '0009']`.
- `avisos: pide con plazo, sin cookies ni referrer, y guarda lo extraído`: `opciones.credentials === 'omit'`, `opciones.referrerPolicy === 'no-referrer'`, `opciones.signal` definido; lo guardado en `cache:v1:senamhi:avisos` no contiene `<script` ni `AVMET_FILAS`.
- `avisos: 30 min sin volver a pedir; forzar vuelve a pedir`: con `ahora` +29 min hay 1 llamada; con `forzar: true`, 2.
- `avisos: una página de mantenimiento no pisa la lectura buena`: lectura buena en `T`; en `T + 2 h` con `responde('<h1>mantenimiento</h1>')` devuelve `t === T` y los mismos datos.
- `avisos: sin guardada, un fallo devuelve null`: con `fetchFn` que lanza, y con `{ ok: false, status: 503 }`.
- `almacenamiento bloqueado`: con `almacen` `undefined`, y con uno cuyos `getItem`/`setItem` lanzan, `cargarAvisos` devuelve los 7 avisos.
- `pronósticos: una localidad que falla no afecta a las otras`: `fetchFn` responde el fixture para `localidad=0001` y lanza para `0009`; el mapa tiene `get('0001').datos.length === 3` y `get('0009') === null`; las URL son las de `urlPronostico`.

- [ ] **Step 2:** `node --test tests/senamhi-cargar.test.js` → FAIL.
- [ ] **Step 3:** Añadir a `site/playas.json` `localidadesSenamhi` y `localidadSenamhi` según `ESPERADO`, respetando el formato de una playa por línea.
- [ ] **Step 4:** Implementar `localidadesDe` y `site/js/senamhi-cargar.js`. El análisis va **dentro** de `pedir`, para que una página inválida cuente como fallo y no se guarde. Plazo `AbortSignal.timeout(20_000)`, `cache: 'no-store'`, `ok` falso lanza.
- [ ] **Step 5:** `npm test` → PASS, incluido `tests/catalogo.test.js`.
- [ ] **Step 6: Comprobación con la fuente real** (usa la red; no entra en `npm test`): con un script temporal fuera del repositorio, llamar a `cargarAvisos(undefined)` y a `cargarPronosticos(undefined, localidadesSenamhi)`. Pasa si los avisos no son `null` y las 19 localidades traen 3 días. Un nombre que no coincida con el título se reporta; no se relaja la comparación.
- [ ] **Step 7: Commit** `feat: consultar SENAMHI desde el navegador con caché`

---

### Task 3: Pantalla

**Files:**
- Modify: `site/js/app.js` (`estado`, `iniciar`, `mostrarDeporte`, `piezas`, `tarjeta`, el `setInterval` y `visibilitychange`), `site/style.css`
- Test: `tests/senamhi.test.js`

**Interfaces:**
- Consumes: Tasks 1 y 2; `el`, `fechaDelDia(estado.dia)`, `horaCorta`, `fechaCorta`, `almacen()`.
- Produces:
  - En `senamhi.js`: `tocaReleer({ intento, fallo }, ahoraMs) -> boolean`: verdadero a los 5 min si la última lectura de avisos dio `null`, y a los 30 min en los demás casos.
  - En `app.js`: `cargarSenamhi({ forzar } = {})`, `bloqueAvisosSenamhi()`, `lineaPronostico(playa)`; estado `senamhi: { avisos: undefined, pronosticos: new Map(), intento: 0, turno: 0 }`.

- [ ] **Step 1: Escribir las pruebas que fallan** (cableado sobre el texto fuente, como `tests/pantalla.test.js`; `app` = `app.js` con saltos `\n`)

```js
test('releer: 30 min, o 5 si falló', () => {
  const M = 60_000;
  assert.equal(tocaReleer({ intento: T, fallo: false }, T + 29 * M), false);
  assert.equal(tocaReleer({ intento: T, fallo: false }, T + 30 * M), true);
  assert.equal(tocaReleer({ intento: T, fallo: true }, T + 5 * M), true);
  assert.equal(tocaReleer({ intento: T, fallo: true }, T + 4 * M), false);
});

test('SENAMHI no entra en la espera de la carga principal', () => {
  const carga = app.slice(app.indexOf('async function iniciar'), app.indexOf('async function refrescar'));
  assert.doesNotMatch(carga.slice(carga.indexOf('Promise.all'), carga.indexOf('pintar();')), /[Ss]enamhi/);
  assert.match(carga, /pintar\(\);[\s\S]*cargarSenamhi\(\{ forzar \}\)/);
});

test('los avisos no tocan el semáforo ni lo que se comparte', () => {
  const entre = (a, b) => app.slice(app.indexOf(a), app.indexOf(b));
  assert.doesNotMatch(entre('function evaluarTodo', 'const COLOR_NIVEL'), /senamhi/i);
  assert.doesNotMatch(entre('function resumenParaCompartir', 'function instalarApp'), /senamhi/i);
  assert.doesNotMatch(leer('../site/js/score.js'), /senamhi/i);
});

test('una respuesta vieja no pisa a la nueva y el pronóstico se une por código', () => {
  assert.match(app, /turno !== estado\.senamhi\.turno/);
  assert.match(app, /pronosticos\.get\(playa\.localidadSenamhi\)/);
});

test('la pestaña abierta vuelve a leer', () => {
  assert.ok((app.match(/tocaReleer\(/g) ?? []).length >= 1);
  assert.match(app.slice(app.indexOf("addEventListener('visibilitychange'")), /releerSenamhi\(\)[\s\S]*setInterval[\s\S]*releerSenamhi\(\)/);
});

test('textos de los avisos y estilo neutro', () => {
  assert.match(app, /No pude comprobar los avisos de SENAMHI/);
  assert.match(app, /en tu playa puede ser menor o no aplicar/);
  assert.match(app, /bloqueOleaje\(oleaje\),\s*bloqueAvisosSenamhi\(\),/);
  const reglas = leer('../site/style.css').match(/\.(avisos-senamhi|pronostico-senamhi)[^{]*\{[^}]*\}/g) ?? [];
  assert.ok(reglas.length >= 2);
  for (const r of reglas) assert.doesNotMatch(r, /--(c-)?(verde|amarillo|naranja|rojo)|border-left/);
});
```

- [ ] **Step 2:** `node --test tests/senamhi.test.js` → FAIL en las pruebas nuevas.
- [ ] **Step 3: Implementar la conexión en `app.js`.**
  - `cargarSenamhi`: incrementa `estado.senamhi.turno` y guarda `intento`. Lanza por separado avisos y pronósticos de `localidadesDe(estado.config.playas, estado.catalogo.localidadesSenamhi)`; al llegar cada grupo, si el turno sigue vigente, lo asigna y llama `pintar()`. Mientras consulta conserva los valores anteriores; los pronósticos se **fusionan** en el `Map`.
  - Se llama sin `await` al final de `iniciar` (después de `pintar()`, con su `forzar`) y en `mostrarDeporte` tras `pintar()` cuando no pasa por `iniciar`.
  - `releerSenamhi()`: si `tocaReleer(...)`, llama `cargarSenamhi()`; y si no toca, no hace nada. En el `setInterval`, va antes de los `return` y solo con `!document.hidden && estado.config`; además llama `pintar()` cuando el `tipo` de `vistaAvisos` deja de ser el que se pintó, para que a las 3 h cambie el texto. En `visibilitychange`, antes de la cadena `if/else` del mar.
  - La edad se mide con `Date.now()`, no con `estado.ahoraMs`.
- [ ] **Step 4: Pintar.**
  - `bloqueAvisosSenamhi()`, según `vistaAvisos(estado.senamhi.avisos, fechaDelDia(estado.dia), Date.now())`: `'nada'` → `null`. En los otros dos casos, `section.avisos-senamhi` con `h2` "Avisos de SENAMHI en la costa" y enlace "Ver avisos en SENAMHI" a `URL_AVISOS` (`target="_blank"`, `rel="noopener noreferrer"`).
    - `'sin-comprobar'`: "No pude comprobar los avisos de SENAMHI".
    - `'lista'`: por aviso, "Aviso N.º {numero}", el título, "Del {inicio} al {fin}" en formato `fechaCorta`, y si hay nivel, "Nivel máximo del aviso: {nivel}; en tu playa puede ser menor o no aplicar". Al pie, "Avisos generales, no por playa. No cambian el semáforo. Leídos {el … a las …}".
  - `lineaPronostico(playa)`: `null` si la playa no tiene localidad o `pronosticoDelDia` da `null`. Si no, `p.pronostico-senamhi` con "SENAMHI · {nombre}: {texto} Máx. {max} °C, mín. {min} °C.". En `tarjeta`, va justo después de la cabecera en las dos ramas, incluida `sin-mar`, fuera de `details`.
  - CSS: usar `--tarjeta`, `--borde`, `--texto` y `--suave`.
- [ ] **Step 5:** `npm test` → PASS.
- [ ] **Step 6: Probar en el navegador** con `npm run build` y `node scripts/serve.mjs` (`http://localhost:8080`), a ancho de celular y de PC. Pasa si:
  - el semáforo aparece sin esperar a SENAMHI;
  - cada tarjeta con localidad muestra su pronóstico y cambia con Hoy, Mañana y Pasado;
  - la sección de avisos coincide con la página de SENAMHI para cada día;
  - al cambiar de deporte y de playas, cada pronóstico corresponde a su playa;
  - bloqueando `www.senamhi.gob.pe` y borrando las claves `cache:v1:senamhi:*`, aparece "No pude comprobar…", no hay pronóstico y el resto funciona;
  - la consola no muestra errores propios de la app.

  La caché y el service worker de pruebas anteriores pueden ocultar cambios: usar una ventana limpia.
- [ ] **Step 7: Commit** `feat: mostrar pronóstico y avisos de SENAMHI`

---

### Task 4: Service worker, CSP y documentación

**Files:**
- Modify: `site/sw.js`, `deploy/vps/nginx-olas.veripago.pe.conf`, `deploy/vps/nginx-olaspaddle.duckdns.org.conf`, `README.md`, `tests/aviso-52-26.test.js:121`
- Test: `tests/senamhi.test.js`

- [ ] **Step 1: Escribir las pruebas que fallan**

```js
test('sin conexión: la caché de la app incluye los módulos de SENAMHI', () => {
  const sw = leer('../site/sw.js');
  assert.match(sw, /const VERSION = 'olas-v17';/);
  assert.match(sw, /'\.\/js\/senamhi\.js'/);
  assert.match(sw, /'\.\/js\/senamhi-cargar\.js'/);
});

test('CSP: toda regla connect-src permite SENAMHI, y solo www', () => {
  for (const f of ['olas.veripago.pe', 'olaspaddle.duckdns.org']) {
    const reglas = leer(`../deploy/vps/nginx-${f}.conf`).match(/connect-src[^;]*;/g) ?? [];
    assert.ok(reglas.length, f);
    for (const r of reglas) assert.match(r, / https:\/\/www\.senamhi\.gob\.pe[ ;]/, f);
    assert.doesNotMatch(leer(`../deploy/vps/nginx-${f}.conf`), /idesep/);
  }
});
```

- [ ] **Step 2:** `node --test tests/senamhi.test.js` → FAIL.
- [ ] **Step 3:** En `sw.js`, `olas-v17` y los dos módulos en `APP`. En `tests/aviso-52-26.test.js:121`, cambiar `'olas-v16'` por `'olas-v\d+'` en la expresión. Añadir el dominio en cada `connect-src` de los dos `.conf`, conservando los finales de línea LF. Si `olas.veripago.pe` solo redirige, se actualiza igual por la prueba.
- [ ] **Step 4:** En `README.md`: en "Qué hace", que el celular lee de SENAMHI el pronóstico por localidad y los avisos de la costa; en "Límites conocidos", que los avisos son generales (no por playa) y no cambian el semáforo, que el pronóstico es por localidad y que SENAMHI recibe la IP del usuario y las localidades consultadas. En `deploy/vps/README.md`, una sección con los pasos de "Publicación" de este plan y que la VPS no llega a SENAMHI.
- [ ] **Step 5:** `npm test` → PASS, 0 fallos.
- [ ] **Step 6: Commit** `feat: permitir SENAMHI en la CSP y documentarlo`

---

## Publicación (fuera de la ejecución: se consulta al usuario antes de cada paso)

1. Integrar la rama en `main` y hacer `push`.
2. En la VPS, **primero la CSP**: ver cuál es el server block activo, guardar una copia, añadir `https://www.senamhi.gob.pe` a sus `connect-src` sin reemplazarlo por el del repositorio (tiene el HTTPS de certbot), `sudo nginx -t` y recargar.
3. Ejecutar `deploy/vps/actualizar-codigo.sh`.
4. Verificar la cabecera CSP del sitio público y probar en un celular con datos móviles: pronóstico, avisos y semáforo. Cloudflare puede tardar unos minutos en entregar la versión nueva.
