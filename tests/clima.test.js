// Bloque "Clima del día": resumen del modelo, y qué avisos de SENAMHI tocan a las playas en pantalla.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  categoriaUv, textoHoras, resumenClima, lineaResumen, avisoToca, avisosParaPlayas, tituloCorto, nombreCorto, lineaAvisos,
} from '../site/js/clima.js';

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

// ---------- Pantalla (cableado sobre el texto fuente; el aspecto se prueba en el navegador) ----------
const leer = (r) => fs.readFileSync(new URL(r, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const app = leer('../site/js/app.js');

test('cada playa tiene su clima arriba de la tarjeta, cerrado por defecto y recordando cuáles se abrieron', () => {
  assert.match(app, /climaAbiertos: new Set\(\)/);
  const clima = app.slice(app.indexOf('function climaPlaya(')).split('\n}\n')[0];
  assert.match(clima, /el\('details', estado\.climaAbiertos\.has\(r\.playa\.id\) \? \{ open: '' \} : \{\}/);
  assert.match(clima, /addEventListener\('toggle'/);
  for (const parte of ['texto', 'avisos', 'detalle']) assert.ok(clima.includes(`contenidoClima('${parte}', r.playa)`), parte);
  const tarjeta = app.slice(app.indexOf('function tarjeta(')).split('\n}\n')[0];
  assert.match(tarjeta, /el\('article', \{ class: 'playa' \}, cabecera, climaPlaya\(r\), avisosFicha\(r\)/);
  assert.match(tarjeta, /class: 'playa sin-datos'[\s\S]*?climaPlaya\(r\)/);
});

test('ya no hay bloque general ni líneas sueltas de SENAMHI en la tarjeta', () => {
  assert.doesNotMatch(app, /bloqueClima|lineaPronostico|lineaAvisosPlaya|detalleAvisosPlaya|Avisos de SENAMHI en la costa/);
});

test('el clima no toca el semáforo', () => {
  const entre = (a, b) => app.slice(app.indexOf(a), app.indexOf(b));
  assert.doesNotMatch(entre('function evaluarTodo', 'const COLOR_NIVEL'), /clima/i);
  const score = leer('../site/js/score.js');
  for (const palabra of ['uv', 'visibilidad', 'sensacion']) assert.ok(!score.split(/[^A-Za-z]+/).includes(palabra), palabra);
});

test('en el celular la tabla se desplaza dentro de su recuadro sin ensanchar la página', () => {
  const css = leer('../site/style.css');
  assert.ok(css.includes('.playa, .playa.sin-datos { min-width: 0; }'), 'la tarjeta puede encogerse');
  assert.match(css, /\.clima-dia \{[^}]*min-width: 0;/);
  assert.match(css, /\.clima-tabla \{[^}]*overflow-x: auto;/);
});

test('sin conexión: versión nueva con el módulo del clima', () => {
  const sw = leer('../site/sw.js');
  assert.match(sw, /const VERSION = 'olas-v\d+';/);
  assert.match(sw, /'\.\/js\/clima\.js'/);
});

// ---------- Avisos dentro de cada playa ----------
test('los avisos de una playa se filtran por su zona', () => {
  assert.match(app, /avisosParaPlayas\(vista\.avisos, \[playa\]\)/);
  assert.doesNotMatch(app, /avisosParaPlayas\([^)]*estado\.config\.playas\)/);
});

test('al llegar SENAMHI se actualiza el clima de cada tarjeta sin repintar', () => {
  const repintar = app.slice(app.indexOf('function repintarSenamhi(')).split('\n}\n')[0];
  assert.match(repintar, /contenidoClima\(parte, estado\.catalogo\.playas\.find/);
  assert.doesNotMatch(repintar, /\bpintar\(\)/);
});

// ---------- Hallazgos de la revisión ----------
test('zona: una zona con apellido, guion, barra o región propia no oculta el aviso', () => {
  for (const t of ['NIEBLA EN LA COSTA SUR DE LIMA', 'LLOVIZNA EN LA COSTA NORTE CHICO', 'LLOVIZNA EN LA COSTA SUR CHICO', 'LLOVIZNA EN LA COSTA NORTE/CENTRO', 'LLOVIZNA EN LA COSTA SUR, LIMA E ICA']) {
    assert.equal(avisoToca(t, LIMA), true, t);
  }
  for (const t of ['LLOVIZNA EN LA COSTA CENTRO-SUR', 'LLOVIZNA EN LA COSTA CENTRO - SUR']) assert.equal(avisoToca(t, ['Tacna']), true, t);
  for (const t of ['LLOVIZNA EN LA COSTA SUR.', 'LLUVIA EN LA COSTA NORTE, SIERRA Y SELVA', 'PRECIPITACIONES EN LA COSTA NORTE Y LA SIERRA']) assert.equal(avisoToca(t, LIMA), false, t);
});

test('un descenso de temperatura no se rotula como calor', () => {
  assert.equal(nombreCorto('DESCENSO DE LA TEMPERATURA DIURNA EN LA COSTA'), 'descenso de temperatura de día');
  assert.equal(nombreCorto('INCREMENTO DE LA TEMPERATURA DIURNA EN LA COSTA'), 'calor de día');
});

test('el título corto no junta zonas de la sierra con las de la costa', () => {
  assert.equal(tituloCorto('LLUVIAS EN LA COSTA NORTE Y SIERRA CENTRO Y SUR'), 'Lluvias en la costa norte y sierra centro y sur');
  assert.equal(tituloCorto('LLUVIA EN LA COSTA, SIERRA Y SELVA'), 'Lluvia en la costa, sierra y selva');
  assert.equal(tituloCorto('PRECIPITACIONES EN LA COSTA NORTE Y SIERRA (EXTENSIÓN DEL AVISO 490)'), 'Precipitaciones en la costa norte');
});

test('publicación: regenerar las copias del mar no puede dejar la VPS sin ellas', () => {
  const doc = leer('../deploy/vps/README.md');
  assert.match(doc, /rm -rf \/home\/PayHub\/mar\.bak && cp -a data\/mar \/home\/PayHub\/mar\.bak &&/);
  assert.match(doc, /actualizar-mar\.sh && test -f data\/mar\/yuyos\.json/);
});

test('con el clima cerrado se dice que las cifras son de modelo', () => {
  const clima = app.slice(app.indexOf('function climaPlaya(')).split(['', '}', ''].join(String.fromCharCode(10)))[0];
  assert.ok(clima.includes('text: `Modelo: ${linea}`'), 'cifras');
  assert.ok(app.includes("`${mayuscula(cielo)} (modelo)`"), 'cielo sin SENAMHI');
});

test('sin aviso del DHN la tarjeta también marca el oleaje como normal', () => {
  const nivel = app.slice(app.indexOf('function nivelDePlaya(')).split(['', '}', ''].join(String.fromCharCode(10)))[0];
  assert.ok(nivel.includes("motivo === 'sin-aviso'"));
});

