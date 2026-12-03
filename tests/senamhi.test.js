// SENAMHI leído desde el celular: lectura de sus páginas y qué se muestra.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  leerListaAvisos, avisosDelDia, vistaAvisos, leerPronostico, pronosticoDelDia, urlPronostico, tocaReleer, localidadesDe,
} from '../site/js/senamhi.js';

const leer = (r) => fs.readFileSync(new URL(r, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const AVISOS = leer('./fixtures/senamhi-avisos.html');
const PRONO = leer('./fixtures/senamhi-pronostico.html');
const LIMA = { id: '0001', dp: '15', nombre: 'Lima Oeste / Callao' };
const H = 3600_000;
const T = Date.parse('2026-12-01T12:00:00-05:00');
const numeros = (fecha) => avisosDelDia(leerListaAvisos(AVISOS), fecha).map((a) => a.numero);

test('urlPronostico: departamento y localidad', () => {
  assert.equal(urlPronostico(LIMA), 'https://www.senamhi.gob.pe/?p=pronostico-detalle&dp=15&localidad=0001');
});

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

test('lista: una fecha imposible es un fallo (si pasara, rompería la pantalla al mostrarla)', () => {
  for (const mala of ['0000-00-00', '2026-13-01', '2026-02-30']) {
    assert.throws(() => leerListaAvisos(AVISOS.replace('"2026-12-03","2026-12-06"', `"${mala}","2026-12-06"`)), mala);
  }
});

test('lista: si cambian los estados o la asignación, es un fallo y no "sin avisos"', () => {
  const mayusculas = AVISOS.replaceAll('["v",', '["V",').replaceAll('["e",', '["E",');
  assert.throws(() => leerListaAvisos(mayusculas), 'estados en mayúscula');
  assert.throws(() => leerListaAvisos('var AVMET_FILAS = null;\nvar AVMET_NIVELES = [[2,"amarillo"]];'), 'otra lista más abajo');
});

test('localidadesDe: con un catálogo anterior (sin localidades) no falla', () => {
  assert.deepEqual(localidadesDe([{ id: 'yuyos' }], undefined), []);
});

test('pronóstico: un día incompleto no toma los datos del siguiente', () => {
  for (const [nombre, roto] of [['sin máxima', PRONO.replace('text-max">29', 'otra">29')], ['sin texto', PRONO.replace('<p class="desc">', '<p>')]]) {
    assert.deepEqual(leerPronostico(roto, LIMA).map((d) => [d.semana, d.dia, d.max]), [['miercoles', 2, 30], ['jueves', 3, 30]], nombre);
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

// ---------- Pantalla (cableado sobre el texto fuente; el aspecto se prueba en el navegador) ----------
const app = leer('../site/js/app.js');
const entre = (a, b) => app.slice(app.indexOf(a), app.indexOf(b));

test('releer: 30 min, o 5 si falló', () => {
  const M = 60_000;
  assert.equal(tocaReleer({ intento: T, fallo: false }, T + 29 * M), false);
  assert.equal(tocaReleer({ intento: T, fallo: false }, T + 30 * M), true);
  assert.equal(tocaReleer({ intento: T, fallo: true }, T + 5 * M), true);
  assert.equal(tocaReleer({ intento: T, fallo: true }, T + 4 * M), false);
});

test('SENAMHI no entra en la espera de la carga principal', () => {
  const carga = entre('async function iniciar', 'async function refrescar');
  assert.doesNotMatch(carga.slice(carga.indexOf('Promise.all'), carga.indexOf('pintar();')), /[Ss]enamhi/);
  assert.match(carga, /pintar\(\);[\s\S]*cargarSenamhi\(\{ forzar \}\)/);
});

test('los avisos no tocan el semáforo ni lo que se comparte', () => {
  assert.doesNotMatch(entre('function evaluarTodo', 'const COLOR_NIVEL'), /senamhi/i);
  assert.doesNotMatch(entre('function resumenParaCompartir', 'function instalarApp'), /senamhi/i);
  assert.doesNotMatch(leer('../site/js/score.js'), /senamhi/i);
});

test('una respuesta vieja no pisa a la nueva y el pronóstico se une por código', () => {
  assert.match(app, /turno !== estado\.senamhi\.turno/);
  assert.match(app, /pronosticos\.get\(playa\.localidadSenamhi\)/);
});

test('la pestaña abierta vuelve a leer', () => {
  assert.match(app, /tocaReleer\(/);
  assert.match(app.slice(app.indexOf("addEventListener('visibilitychange'")), /releerSenamhi\(\)[\s\S]*setInterval[\s\S]*releerSenamhi\(\)/);
});

test('nada de SENAMHI puede dejar la pantalla sin semáforo', () => {
  for (const nombre of ['contenidoDia', 'lineaPronostico']) {
    const cuerpo = app.slice(app.indexOf(`function ${nombre}(`)).split('\n}\n')[0];
    assert.match(cuerpo, /try \{[\s\S]*\} catch/, nombre);
  }
  assert.doesNotMatch(app, /catalogo\.localidadesSenamhi(?! \?\? \[\])/);
});

test('al llegar SENAMHI se cambian solo sus huecos, sin repintar la pantalla', () => {
  const consulta = entre('function cargarSenamhi', 'function releerSenamhi');
  const relectura = app.slice(app.indexOf('function releerSenamhi')).split('\n}\n')[0];
  for (const cuerpo of [consulta, relectura]) {
    assert.doesNotMatch(cuerpo, /\bpintar\(\)/);
    assert.match(cuerpo, /repintarSenamhi\(\)/);
  }
  assert.match(leer('../site/style.css'), /\[data-senamhi\]:empty \{ display: none; \}/);
});

test('bloque del clima: textos, lugar y estilo neutro', () => {
  assert.match(app, /No pude comprobar los avisos de SENAMHI/);
  assert.match(app, /Avisos generales: en tu playa pueden no aplicar/);
  assert.match(app, /bloqueOleaje\(oleaje\),\s*bloqueClima\(resultados\),/);
  const reglas = leer('../site/style.css').match(/\.(clima-dia|pronostico-senamhi)[^{}]*\{[^}]*\}/g) ?? [];
  assert.ok(reglas.length >= 2);
  for (const r of reglas) assert.doesNotMatch(r, /--(c-)?(verde|amarillo|naranja|rojo)|border-left/);
});

// ---------- Publicación ----------
test('sin conexión: la caché de la app incluye los módulos de SENAMHI', () => {
  const sw = leer('../site/sw.js');
  assert.match(sw, /const VERSION = 'olas-v\d+';/);
  assert.match(sw, /'\.\/js\/senamhi\.js'/);
  assert.match(sw, /'\.\/js\/senamhi-cargar\.js'/);
});

test('CSP: toda regla connect-src permite SENAMHI, y solo www', () => {
  for (const f of ['olas.veripago.pe', 'olaspaddle.duckdns.org']) {
    const conf = leer(`../deploy/vps/nginx-${f}.conf`);
    const reglas = conf.match(/connect-src[^;]*;/g) ?? [];
    assert.ok(reglas.length, f);
    for (const r of reglas) assert.match(r, / https:\/\/www\.senamhi\.gob\.pe[ ;]/, f);
    assert.doesNotMatch(conf, /idesep/);
  }
});
