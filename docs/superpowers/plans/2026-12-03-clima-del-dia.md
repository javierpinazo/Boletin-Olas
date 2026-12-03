# Bloque "Clima del día": plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** reemplazar la sección de avisos por un bloque cerrado por defecto con el clima y pronóstico del día de la "mejor opción", expandible al detalle.

**Architecture:** la copia del mar que ya genera la VPS suma campos de Open-Meteo. Un módulo nuevo, `site/js/clima.js`, resume el día y decide qué avisos se muestran. `site/js/app.js` pinta el bloque; lo que viene de SENAMHI sigue entrando en "huecos" sin repintar la pantalla.

**Tech Stack:** JavaScript con módulos ES, sin dependencias; `node --test` (Node 22).

**Spec:** [docs/superpowers/specs/2026-12-03-clima-del-dia-design.md](../specs/2026-12-03-clima-del-dia-design.md)

## Global Constraints

- Sin dependencias de npm. Siguen siendo dos consultas a Open-Meteo para todo el catálogo.
- Nada de esto cambia el semáforo ni "Comparte el día".
- `app.js` no importa nombres **nuevos** de módulos existentes: durante una actualización el service worker puede mezclar un `app.js` nuevo con un módulo guardado, y la página quedaría en blanco. Lo nuevo va en `clima.js`.
- Un dato ausente (`null` o `undefined`) nunca se trata como 0: se omite.
- Todo texto externo llega con `textContent` (función `el`). El CSP no permite el atributo `style`.
- El bloque y sus avisos no usan fondo ni franja con color de nivel o de semáforo.
- Ventana: `config.ventana` (06 a 19 h).
- Línea base: `npm test` pasa 379 de 379.
- Git: rama `feat/clima-del-dia`. Los commits requieren autorización del usuario al aprobar la ejecución; sin ella, se omiten. Sin `push` ni cambios en la VPS (ver "Publicación").

## Review Focus

1. Copia del mar anterior, sin campos nuevos: no aparece "UV 0", "null" ni "NaN" (tarea 2).
2. Horas sueltas con visibilidad o UV en `null`: no cuentan como niebla ni como 0 (tarea 2).
3. Llegan datos de SENAMHI con el bloque abierto: sigue abierto y la pantalla no se mueve (tarea 3).
4. Cambian el día, el deporte o las playas: el título nombra la playa correcta y el filtro de zona sigue a las playas en pantalla (tarea 3).
5. Título de aviso con una redacción no prevista: se muestra (tarea 2).

---

## Archivos

| Archivo | Responsabilidad |
|---|---|
| `site/js/mar.js` | Pedir y combinar los campos nuevos |
| `site/js/clima.js` (nuevo) | Funciones puras: resumen del día, filtro y nombres cortos de avisos |
| `site/js/app.js`, `site/style.css` | Bloque en pantalla |
| `site/js/sports.js`, `site/sw.js`, `README.md`, `deploy/vps/README.md` | Texto de visibilidad, versión sin conexión, documentación |
| `tests/mar.test.js`, `tests/clima.test.js` (nuevo), `tests/senamhi.test.js` | Pruebas |

---

### Task 1: Campos nuevos en la copia del mar

**Files:** Modify: `site/js/mar.js`, `tests/mar.test.js`

**Interfaces — Produces:** cada fila de `combinarHoras` suma `uv`, `sensacion` (°C), `humedad` (%), `lluvia` (mm), `probLluvia` (%), `visibilidad` (m), `sale` y `pone` (`'05:33'`), con `null` donde no hay dato.

- [ ] **Step 1: Pruebas que fallan** en `tests/mar.test.js`:

```js
test('urls: el viento pide además UV, sensación, humedad, lluvia, visibilidad y sol', async () => {
  const u = urlViento({ lat: 1, lon: 2 });
  for (const campo of ['uv_index', 'apparent_temperature', 'relative_humidity_2m', 'precipitation', 'precipitation_probability', 'visibility']) assert.match(u, new RegExp(`[=,]${campo}[,&]`), campo);
  assert.match(u, /&daily=sunrise,sunset/);
  assert.doesNotMatch(urlMar({ lat: 1, lon: 2 }), /daily=/);
  const urls = [];
  const falso = async (url) => { urls.push(url); return { ok: true, json: async () => (url.includes('marine') ? marJson : vientoJson) }; };
  await cargarMarVarias([{ lat: 1, lon: 2 }], falso);
  assert.equal(urls.filter((x) => /&daily=sunrise,sunset/.test(x)).length, 1);
});

test('combinarHoras: clima y salida y puesta del sol de cada fecha', () => {
  const viento = { hourly: { ...vientoJson.hourly, uv_index: [0.05, null], visibility: [1140, 800], apparent_temperature: [28.2, 28.8], relative_humidity_2m: [94, 88], precipitation: [0, 0.1], precipitation_probability: [0, 3] },
    daily: { time: ['2026-10-09'], sunrise: ['2026-10-09T05:33'], sunset: ['2026-10-09T18:21'] } };
  const [a, b] = combinarHoras(marJson, viento);
  assert.deepEqual([a.uv, a.visibilidad, a.sensacion, a.humedad, a.lluvia, a.probLluvia, a.sale, a.pone], [0.05, 1140, 28.2, 94, 0, 0, '05:33', '18:21']);
  assert.equal(b.uv, null);
});
```

En la prueba existente `combinarHoras une por hora…`, añadir al objeto esperado `uv`, `sensacion`, `humedad`, `lluvia`, `probLluvia`, `visibilidad`, `sale` y `pone` en `null`.

- [ ] **Step 2:** `node --test tests/mar.test.js` → FAIL.
- [ ] **Step 3:** En `CAMPOS_VIENTO`: `uv_index: 'uv'`, `apparent_temperature: 'sensacion'`, `relative_humidity_2m: 'humedad'`, `precipitation: 'lluvia'`, `precipitation_probability: 'probLluvia'`, `visibility: 'visibilidad'`. `&daily=sunrise,sunset` solo en las dos URL de viento (`urlViento` y la de `cargarMarVarias`); `urlVarias` no cambia porque la usa `pico.js`. `combinarHoras` toma `viento.daily` si existe y pone `sale` y `pone` en las filas de cada fecha.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5: Comprobación real** (red; script temporal fuera del repositorio): `cargarMarVarias` con todo el catálogo. Pasa si responde para las 44 playas y Yuyos trae `uv`, `visibilidad` y `sale` en las horas de hoy. Anotar el tamaño de una copia.
- [ ] **Step 6: Commit** `feat: traer UV, visibilidad y más clima en la copia del mar`

---

### Task 2: Resumen del día y avisos relevantes

**Files:** Create: `site/js/clima.js`, `tests/clima.test.js`

**Interfaces:**
- Consumes: filas de la tarea 1 como `horasDia: [{ hora: 'AAAA-MM-DDTHH:00', dato }]`; `Aviso` de `senamhi.js` (`titulo`, …); `normalizar` de `catalogo.js`.
- Produces:
  - `categoriaUv(valor) -> { valor: number, etiqueta: string } | null`
  - `textoHoras(horas: number[]) -> string` (`[7,8,9,18]` → `'7–9 h, 18 h'`)
  - `resumenClima(horasDia) -> { temp: {min,max}|null, uv: {valor,etiqueta}|null, niebla: {tipo:'Niebla'|'Neblina', horas:number[]}|null, sensacion: number|null, lluvia: {mm:number, horas:number[]}|null, humedad: {min,max}|null, sol: {sale,pone}|null }` (temperaturas y sensación redondeadas a entero; mm a un decimal)
  - `lineaResumen(resumen) -> string` (partes presentes unidas con ` · `, en el orden temperatura, UV, niebla, sensación, lluvia)
  - `avisoToca(titulo, regiones: string[]) -> boolean`
  - `avisosParaPlayas(avisos, playas) -> Aviso[]`
  - `tituloCorto(titulo) -> string`, `nombreCorto(titulo) -> string`
  - `lineaAvisos(avisos) -> string`

- [ ] **Step 1: Pruebas que fallan** en `tests/clima.test.js`:

```js
const h = (n, dato) => ({ hora: `2026-12-03T${String(n).padStart(2, '0')}:00`, dato });

test('UV: categorías en sus límites', () => {
  const cat = (v) => categoriaUv(v)?.etiqueta;
  assert.deepEqual([0, 2.4, 2.5, 5.4, 5.5, 7.4, 7.5, 10.4, 10.5].map(cat), ['bajo', 'bajo', 'moderado', 'moderado', 'alto', 'alto', 'muy alto', 'muy alto', 'extremo']);
  assert.deepEqual(categoriaUv(9.75), { valor: 10, etiqueta: 'muy alto' });
  assert.equal(categoriaUv(null), null);
});

test('horas en tramos', () => {
  assert.equal(textoHoras([7, 8, 9, 18]), '7–9 h, 18 h');
});

test('niebla bajo 1 km; si no hay, neblina bajo 5 km', () => {
  const dia = [[6, 1140], [7, 800], [8, 700], [9, 999], [10, 1000]].map(([n, v]) => h(n, { visibilidad: v }));
  assert.deepEqual(resumenClima(dia).niebla, { tipo: 'Niebla', horas: [7, 8, 9] });
  assert.deepEqual(resumenClima([h(6, { visibilidad: 1000 }), h(7, { visibilidad: 4999 }), h(8, { visibilidad: 5000 })]).niebla, { tipo: 'Neblina', horas: [6, 7] });
  assert.equal(resumenClima([h(6, { visibilidad: 5000 })]).niebla, null);
});

test('sensación solo si supera en 2 °C o más a la máxima del aire', () => {
  const s = (sensacion) => resumenClima([h(12, { tempAire: 28, sensacion })]).sensacion;
  assert.equal(s(29.9), null);
  assert.equal(s(30), 30);
});

test('lluvia solo desde 0,1 mm en la ventana, con sus horas', () => {
  assert.equal(resumenClima([h(6, { lluvia: 0 })]).lluvia, null);
  assert.deepEqual(resumenClima([h(6, { lluvia: 0.1 }), h(7, { lluvia: 0 }), h(8, { lluvia: 0.2 })]).lluvia, { mm: 0.3, horas: [6, 8] });
});

test('datos ausentes se omiten: nunca cuentan como 0', () => {
  const vacio = resumenClima([h(6, {}), h(7, { visibilidad: null, uv: null, tempAire: null, lluvia: null, sensacion: null, humedad: null })]);
  assert.deepEqual(vacio, { temp: null, uv: null, niebla: null, sensacion: null, lluvia: null, humedad: null, sol: null });
  assert.equal(lineaResumen(vacio), '');
  assert.equal(resumenClima([h(6, { visibilidad: null }), h(7, { visibilidad: 20000 })]).niebla, null);
});

test('línea del resumen', () => {
  const r = resumenClima([h(7, { tempAire: 24, visibilidad: 800, uv: 0.8, sensacion: 28 }), h(12, { tempAire: 28, visibilidad: 30000, uv: 9.75, sensacion: 33.2, sale: '05:33', pone: '18:21', humedad: 71 })]);
  assert.equal(lineaResumen(r), '24–28 °C · UV 10 muy alto · Niebla 7 h · Sensación hasta 33 °C');
  assert.deepEqual(r.sol, { sale: '05:33', pone: '18:21' });
});

const LIMA = ['Lima', 'Callao'];
test('zona: se oculta solo si el título nombra zonas de costa y ninguna coincide', () => {
  assert.equal(avisoToca('PRECIPITACIONES EN LA COSTA NORTE Y SIERRA (EXTENSIÓN DEL AVISO 490)', LIMA), false);
  assert.equal(avisoToca('LLOVIZNA EN LA COSTA SUR', LIMA), false);
  assert.equal(avisoToca('LLOVIZNA EN LA COSTA CENTRO Y SUR', LIMA), true);
  assert.equal(avisoToca('LLOVIZNA EN LA COSTA SUR', ['Ica']), true);
  assert.equal(avisoToca('INCREMENTO DE VIENTO EN LA COSTA CENTRO', ['Ica']), true);
  assert.equal(avisoToca('LLOVIZNA EN LA COSTA SUR', ['Lima', 'Tacna']), true);
});

test('zona: ante la duda se muestra', () => {
  for (const t of ['INCREMENTO DE TEMPERATURA DIURNA EN LA COSTA Y SIERRA', 'LLUVIA EN TUMBES Y PIURA', 'INCREMENTO DE VIENTO EN LA SIERRA SUR Y COSTA', 'NIEBLA EN LA COSTA OCCIDENTAL', 'VIENTO EN LA COSTA NORTE Y EN EL LITORAL']) {
    assert.equal(avisoToca(t, LIMA), true, t);
  }
  assert.equal(avisoToca('LLOVIZNA EN LA COSTA SUR', []), true);
});

test('avisosParaPlayas usa las regiones de todas las playas en pantalla', () => {
  const avisos = [{ titulo: 'LLOVIZNA EN LA COSTA SUR' }, { titulo: 'PRECIPITACIONES EN LA COSTA NORTE Y SIERRA' }];
  assert.deepEqual(avisosParaPlayas(avisos, [{ region: 'Piura' }, { region: 'Lima' }]), [avisos[1]]);
});

test('títulos y nombres cortos', () => {
  assert.equal(tituloCorto('INCREMENTO DE TEMPERATURA DIURNA EN LA COSTA Y SIERRA (EXTENSIÓN DEL AVISO 488)'), 'Incremento de temperatura diurna en la costa');
  assert.equal(tituloCorto('PRECIPITACIONES EN LA COSTA NORTE Y SIERRA'), 'Precipitaciones en la costa norte');
  assert.equal(tituloCorto('LLUVIA EN TUMBES Y PIURA'), 'Lluvia en Tumbes y Piura');
  const nombres = ['INCREMENTO DE TEMPERATURA DIURNA EN LA COSTA Y SIERRA', 'INCREMENTO DE VIENTO EN LA COSTA CENTRO Y SUR', 'LLOVIZNA EN LA COSTA SUR', 'PRECIPITACIONES EN LA COSTA NORTE', 'NIEBLA EN LA COSTA'].map(nombreCorto);
  assert.deepEqual(nombres, ['calor de día', 'viento', 'llovizna', 'lluvia', 'niebla']);
  assert.equal(lineaAvisos([{ titulo: 'LLOVIZNA EN LA COSTA SUR' }]), '⚠ 1 aviso de SENAMHI: llovizna');
  assert.equal(lineaAvisos([{ titulo: 'LLOVIZNA EN LA COSTA SUR' }, { titulo: 'LLOVIZNA EN LA COSTA CENTRO' }]), '⚠ 2 avisos de SENAMHI: llovizna');
});
```

- [ ] **Step 2:** `node --test tests/clima.test.js` → FAIL: no existe `clima.js`.
- [ ] **Step 3: Implementar `site/js/clima.js`.**
  - UV se redondea antes de clasificar: ≤2 bajo, ≤5 moderado, ≤7 alto, ≤10 muy alto, más extremo.
  - Zonas: norte = Tumbes, Piura, Lambayeque, La Libertad; centro = Áncash, Lima, Callao, Ica; sur = Ica, Arequipa, Moquegua, Tacna.
  - Sobre el título normalizado, tomar cada aparición de `costa` o `litoral` con la lista de zonas que le sigue (`norte`, `centro`, `central`, `sur`, unidas por `,` o `y`). Se muestra si no hay apariciones, si alguna no tiene lista, si no hay regiones, o si la unión de zonas toca alguna región.
  - `tituloCorto`: quitar `(extensión del aviso …)`, ` y sierra` y `sierra y `; minúsculas en español con mayúscula inicial y en los nombres de las once regiones del catálogo.
  - `nombreCorto`: temperatura diurna → `calor de día`; viento → `viento`; llovizna → `llovizna`; precipitaciones o lluvia → `lluvia`; otro → el título corto en minúsculas hasta ` en `.
  - `lineaAvisos`: cantidad de avisos y nombres cortos sin repetir.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5: Commit** `feat: resumen del clima del día y avisos según la zona`

---

### Task 3: El bloque en pantalla

**Files:** Modify: `site/js/app.js`, `site/style.css`, `tests/senamhi.test.js`; Test: `tests/clima.test.js`

**Interfaces:**
- Consumes: tarea 2; de `app.js`: `el`, `hueco`, `vistaDeAvisos`, `pronosticoDelDia`, `URL_AVISOS`, `climaDelDia`, `estadoDia`, `estadoMar`, `fechaCorta`, `momento`, `NOMBRE_DIA`.
- Produces: `bloqueClima(resultados)`, `contenidoDia(parte /* 'texto' | 'avisos-linea' | 'detalle' */)`; estado `climaAbierto: false`, `climaDe: null` (`{ playa, etiquetaCielo }`). Huecos `dia:texto`, `dia:avisos-linea`, `dia:detalle`.

- [ ] **Step 1: Pruebas.** En `tests/senamhi.test.js` sustituir las que fijan la sección anterior:
  - `nada de SENAMHI puede dejar la pantalla sin semáforo`: los nombres pasan a ser `contenidoDia` y `lineaPronostico`.
  - `textos de los avisos y estilo neutro` queda así:

```js
test('bloque del clima: textos, lugar y estilo neutro', () => {
  assert.match(app, /No pude comprobar los avisos de SENAMHI/);
  assert.match(app, /Avisos generales: en tu playa pueden no aplicar/);
  assert.match(app, /bloqueOleaje\(oleaje\),\s*bloqueClima\(resultados\),/);
  const reglas = leer('../site/style.css').match(/\.(clima-dia|pronostico-senamhi)[^{}]*\{[^}]*\}/g) ?? [];
  assert.ok(reglas.length >= 2);
  for (const r of reglas) assert.doesNotMatch(r, /--(c-)?(verde|amarillo|naranja|rojo)|border-left/);
});
```

  En `tests/clima.test.js` (`app` = texto de `app.js` con saltos `\n`):

```js
test('bloque: cerrado por defecto, recuerda si se abrió y habla de la mejor opción', () => {
  assert.match(app, /climaAbierto: false/);
  const bloque = app.slice(app.indexOf('function bloqueClima(')).split('\n}\n')[0];
  assert.match(bloque, /estadoDia\(resultados\)\.mejor\?\.playa/);
  assert.match(bloque, /el\('details', estado\.climaAbierto \? \{ open: '' \} : \{\}/);
  assert.match(bloque, /addEventListener\('toggle'/);
});

test('el filtro de zona usa las playas en pantalla y el clima no toca el semáforo', () => {
  assert.match(app, /avisosParaPlayas\([^)]*estado\.config\.playas\)/);
  const entre = (a, b) => app.slice(app.indexOf(a), app.indexOf(b));
  assert.doesNotMatch(entre('function evaluarTodo', 'const COLOR_NIVEL'), /clima/i);
  assert.doesNotMatch(leer('../site/js/score.js'), /\buv\b|visibilidad|sensacion/);
});
```

- [ ] **Step 2:** `npm test` → FAIL en esas pruebas.
- [ ] **Step 3: Implementar.**
  - `bloqueClima(resultados)`: resultado de `estadoDia(resultados).mejor?.playa` o, si no hay, el primero de la lista; guarda `estado.climaDe`. `section.clima-dia` con un `details`.
  - `summary`: `h2` "Clima de {hoy|mañana|pasado mañana} · {playa}"; hueco `dia:texto`; `p` con `lineaResumen(resumenClima(r.horasDia))` si no está vacía; si la copia de esa playa está `'viejo'`, `p` "Datos del modelo de hace más de 4 horas"; hueco `dia:avisos-linea`.
  - Cuerpo: tabla "Hora | UV | Visibilidad | Sensación | Lluvia | Humedad" sobre `r.horasDia` (visibilidad en km con un decimal; lluvia "0,1 mm · 3 %"; dato ausente "—"), solo si alguna hora trae alguno; "Sol: {sale} – {pone}"; hueco `dia:detalle`; nota "UV, visibilidad y sensación son de modelo (Open-Meteo), no medidos. La visibilidad es en el aire, no en el agua.". La tabla va en un contenedor con desplazamiento horizontal propio.
  - `contenidoDia(parte)`, con `try/catch` (ante un error: en `avisos-linea` el texto de "no pude comprobar"; en las otras, nada):
    - `texto`: `pronosticoDelDia(...).texto` de la localidad de la playa, tal cual; si no hay, `etiquetaCielo` con mayúscula inicial, o nada.
    - `avisos-linea`: según `vistaDeAvisos()`: `'sin-comprobar'` → "⚠ No pude comprobar los avisos de SENAMHI"; `'lista'` → `lineaAvisos(avisosParaPlayas(vista.avisos, estado.config.playas))` si queda alguno; si no, nada.
    - `detalle`: "SENAMHI · {localidad}: {texto} Máx. {max} °C, mín. {min} °C." (reutilizar `lineaPronostico`); luego, por aviso filtrado, `tituloCorto` y "Hasta el {fin} · nivel máx. {nivel}" (sin la segunda parte si no hay nivel); al pie "Avisos generales: en tu playa pueden no aplicar. Leídos {momento}." y enlace "Ver avisos en SENAMHI". Con `'sin-comprobar'`, el mensaje y el enlace.
  - `repintarSenamhi`: los ids `dia:*` llaman a `contenidoDia`; los demás siguen siendo playas.
  - Los datos del lugar de `bloqueAvisosSenamhi` y `avisosSenamhi` desaparecen.
  - En `tarjeta`, `lineaPronostico(r.playa)` pasa dentro de `detalles`, después del motivo; en la rama `sin-mar` queda a la vista.
  - CSS: `.clima-dia` con `--tarjeta`, `--borde`, `--texto`, `--suave`, `--acento`; `summary` de al menos 44 px con la misma flecha que `.temperatura`.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5: Navegador.** Generar datos locales con `npm run mar`, `npm run build` y `node scripts/serve.mjs <puerto sin usar antes> --local` (sin `--local` se leerían las copias de la VPS, que aún no tienen los campos). Pasa si, en ancho de PC y en un marco de 375 px:
  - el bloque aparece cerrado, con texto, resumen y avisos, sin desborde horizontal de la página;
  - al abrir, la tabla coincide con la copia de esa playa;
  - cambia de playa y de día con Hoy, Mañana, Pasado y con cada deporte;
  - con playas de Lima no aparecen avisos solo de la costa norte o sur;
  - con SENAMHI bloqueado y sin caché, el aviso de "no pude comprobar" se ve cerrado y el resumen del modelo sigue;
  - abierto, al llegar SENAMHI con retraso, sigue abierto y la pantalla no se mueve;
  - con una copia sin los campos nuevos no sale "null", "NaN" ni "UV 0".
- [ ] **Step 6: Commit** `feat: bloque de clima del día, cerrado y expandible`

---

### Task 4: Versión sin conexión y documentación

**Files:** Modify: `site/sw.js`, `site/js/sports.js:104`, `README.md`, `deploy/vps/README.md`, `tests/senamhi.test.js`; Test: `tests/clima.test.js`

- [ ] **Step 1: Prueba que falla:**

```js
test('sin conexión: versión nueva con el módulo del clima', () => {
  const sw = leer('../site/sw.js');
  assert.match(sw, /const VERSION = 'olas-v18';/);
  assert.match(sw, /'\.\/js\/clima\.js'/);
});
```

  y en `tests/senamhi.test.js` cambiar `'olas-v17'` por `'olas-v\d+'` en su expresión.

- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** `olas-v18` y `./js/clima.js` en `APP`. En `sports.js`, "No hay datos de visibilidad ni de corrientes." pasa a "No hay datos de visibilidad en el agua ni de corrientes." (ajustar la prueba que fije el texto anterior, si la hay). README: el bloque "Clima del día", sus datos de modelo, el filtro de avisos por título, y "visibilidad en el agua" en los límites. `deploy/vps/README.md`: los pasos de "Publicación".
- [ ] **Step 4:** `npm test` → PASS, 0 fallos.
- [ ] **Step 5: Commit** `docs: clima del día y versión sin conexión`

---

## Publicación (fuera de la ejecución: se consulta al usuario antes)

1. Integrar la rama en `main` y hacer `push`.
2. En la VPS, `deploy/vps/actualizar-codigo.sh`.
3. Regenerar las copias del mar sin perder las actuales si falla: `cp -a data/mar /home/PayHub/mar.bak`, apartar `data/mar` y ejecutar `deploy/vps/actualizar-mar.sh`; si falla, restaurar la copia. (La tarea solo vuelve a consultar copias de casi 3 h.)
4. Verificar que `https://olaspaddle.duckdns.org/data/mar/yuyos.json` trae `uv` y `visibilidad`, y probar en un celular. La versión nueva se ve en la segunda apertura.

La CSP no cambia.
