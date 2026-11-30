// El mar lo consulta la VPS cada 3 h y la app lee su copia. Nada en verde con una copia de más de 4 h.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { estadoMar, cargarMarServidor, urlMarPlaya } from '../site/js/mar-servidor.js';
import { actualizarMar, tocaActualizar } from '../job/mar.js';
import { armarSitio } from '../scripts/build-site.mjs';
import { DEPORTES, IDS } from '../site/js/sports.js';
import { evaluarPlayaDia, describirSinBloque } from '../site/js/score.js';

const leer = (r) => fs.readFileSync(new URL(r, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const T = Date.parse('2026-10-09T14:00:00Z');
const hace = (min) => new Date(T - min * 60_000).toISOString();

test('estado de la copia: normal, atrasada y vieja', () => {
  assert.equal(estadoMar(hace(0), T), 'ok');
  assert.equal(estadoMar(hace(185), T), 'ok');
  assert.equal(estadoMar(hace(186), T), 'atrasado');
  assert.equal(estadoMar(hace(240), T), 'atrasado');
  assert.equal(estadoMar(hace(241), T), 'viejo');
  for (const malo of [undefined, null, '', 'ayer']) assert.equal(estadoMar(malo, T), 'viejo', String(malo));
});

test('copia de más de 4 h: ningún deporte sale en verde y lo rojo sigue rojo', () => {
  const config = JSON.parse(leer('../site/config.json'));
  const playa = JSON.parse(leer('../site/playas.json')).playas.find((p) => p.id === 'punta-hermosa');
  const FECHA = '2026-10-09';
  const aviso = {
    numero: '1', validoHasta: '2026-10-12',
    tramos: [{ nombre: 'C', desde: 'chancay', hasta: 'san juan de marcona', desdeExclusivo: true, linea: [{ nivel: 'normal', desde: `${FECHA}T00:00:00-05:00` }] }],
  };
  const dhn = { generadoEn: `${FECHA}T10:31:00Z`, parseError: false, aviso };
  const ideal = {
    sup: { hs: 0.4, vientoKmh: 8 }, surf: { hs: 1.5, vientoKmh: 9 }, viento: { hs: 1, vientoKmh: 33, rafagaKmh: 44 },
    buceo: { hs: 0.5, vientoKmh: 9 }, nado: { hs: 0.4, vientoKmh: 8 },
  };
  for (const id of IDS) {
    const horas = [10, 11, 12].map((h) => ({ hora: `${FECHA}T${h}:00`, tp: 9, tpPico: 14, dirOla: 240, dirViento: 240, rafagaKmh: 12, ...ideal[id] }));
    const ev = (extra) => evaluarPlayaDia({
      playa: { ...playa, factorOla: 1, factorOlaDhn: undefined }, horasCrudas: horas, aviso, dhn, ahoraMs: Date.parse(`${FECHA}T11:00:00Z`),
      config, perfil: DEPORTES[id], mareas: [{ tipo: 'bajamar', hora: 11 }], ...extra,
    });
    assert.equal(ev({}).color, 'verde', id);
    const viejo = ev({ marViejo: true });
    assert.equal(viejo.color, 'amarillo', id);
    assert.ok(viejo.horas.every((h) => h.color === 'amarillo'), id);
    assert.ok(viejo.notas.some((n) => /más de 4 horas/.test(n)), id);
    assert.equal(ev({ marViejo: true, tsunamiAlerta: true }).color, 'rojo', id);
  }
  assert.equal(describirSinBloque('calmo', { factor: 'mar', color: 'amarillo' }).chip, 'Datos antiguos');
});

// ---------- App: lee la copia de la VPS ----------

const dos = [{ id: 'yuyos' }, { id: 'ancon' }];
const copia = { consultadoEn: hace(10), horas: [{ hora: '2026-10-09T09:00', hs: 1 }] };

test('cargarMarServidor: una copia por playa; la que falta queda sin datos', async () => {
  assert.equal(urlMarPlaya('yuyos'), './data/mar/yuyos.json');
  const r = await cargarMarServidor(dos, async (url) => {
    if (url.includes('ancon')) throw new Error('404');
    return copia;
  });
  assert.deepEqual(r, [copia, null]);
});

test('cargarMarServidor: si no llega ninguna, falla (para usar la guardada en el celular)', async () => {
  await assert.rejects(cargarMarServidor(dos, async () => { throw new Error('sin red'); }), /sin red/);
  await assert.rejects(cargarMarServidor(dos, async () => ({ horas: 'x' })), /copia del mar/);
});

test('app.js lee el mar de la VPS y no consulta Open-Meteo', () => {
  const app = leer('../site/js/app.js');
  assert.match(app, /cargarMarServidor\(playas, cargarJson\)/);
  assert.doesNotMatch(app, /cargarMarVarias|cargarMar\(|cargarPeriodoPico/);
  assert.match(app, /marViejo: estadoMar\(/);
  assert.match(app, /Mar consultado a las/);
  assert.match(leer('../site/sw.js'), /const VERSION = 'olas-v\d+';/);
  assert.match(leer('../site/sw.js'), /'\.\/js\/mar-servidor\.js'/);
});

// ---------- Tarea de la VPS ----------

const catalogo = [{ id: 'yuyos', lat: -12.149, lon: -77.026 }, { id: 'ancon', lat: -11.77, lon: -77.17 }];
const carpeta = () => fs.mkdtempSync(path.join(os.tmpdir(), 'mar-'));
const buenas = {
  cargarMar: async (p) => p.map(() => [{ hora: '2026-10-09T09:00', hs: 1, tp: 9 }]),
  cargarPico: async (p) => p.map(() => ({ '2026-10-09T09:00': 13 })),
};
const falla = async () => { throw new Error('Open-Meteo respondió 429'); };
const leerCopia = (d, id) => JSON.parse(fs.readFileSync(path.join(d, `${id}.json`), 'utf8'));

test('tocaActualizar: sin copias o con 2 h 50 min o más', () => {
  const d = carpeta();
  const guardar = (id, min) => fs.writeFileSync(path.join(d, `${id}.json`), JSON.stringify({ consultadoEn: hace(min), horas: [] }));
  assert.equal(tocaActualizar(catalogo, d, T), true);
  for (const p of catalogo) guardar(p.id, 169);
  assert.equal(tocaActualizar(catalogo, d, T), false);
  guardar('ancon', 170);
  assert.equal(tocaActualizar(catalogo, d, T), true);
  fs.writeFileSync(path.join(d, 'ancon.json'), '{roto');
  assert.equal(tocaActualizar(catalogo, d, T), true);
});

// Con el cron cada 15 minutos, una consulta que tarda unos segundos no puede aplazar la siguiente.
test('con revisiones cada 15 minutos se actualiza cada 3 horas', async () => {
  const d = carpeta();
  const escritas = [];
  for (let min = 0; min <= 9 * 60; min += 15) {
    const r = await actualizarMar(catalogo, d, { ahora: T + min * 60_000, ...buenas });
    if (r.actualizado) escritas.push(min);
  }
  assert.deepEqual(escritas, [0, 180, 360, 540]);
});

test('actualizarMar: guarda una copia por playa con la hora de consulta y el periodo pico', async () => {
  const d = carpeta();
  assert.deepEqual(await actualizarMar(catalogo, d, { ahora: T, ...buenas }), { actualizado: true, playas: 2, conPico: true });
  assert.deepEqual(leerCopia(d, 'yuyos'), { consultadoEn: new Date(T).toISOString(), horas: [{ hora: '2026-10-09T09:00', hs: 1, tp: 9, tpPico: 13 }] });
  assert.deepEqual(fs.readdirSync(d).sort(), ['ancon.json', 'yuyos.json']);
});

test('actualizarMar: si falla oleaje o viento, se conserva la copia anterior', async () => {
  const d = carpeta();
  await actualizarMar(catalogo, d, { ahora: T, ...buenas });
  const antes = leerCopia(d, 'yuyos');
  await assert.rejects(actualizarMar(catalogo, d, { ahora: T + 4 * 3600_000, ...buenas, cargarMar: falla }), /429/);
  assert.deepEqual(leerCopia(d, 'yuyos'), antes);
});

test('actualizarMar: una respuesta sin oleaje no borra la copia buena', async () => {
  const d = carpeta();
  await actualizarMar(catalogo, d, { ahora: T, ...buenas });
  const vacia = async (p) => p.map(() => [{ hora: '2026-10-09T09:00', hs: null }]);
  await assert.rejects(actualizarMar(catalogo, d, { ahora: T + 4 * 3600_000, ...buenas, cargarMar: vacia }), /sin datos de oleaje/);
  assert.equal(leerCopia(d, 'yuyos').horas[0].hs, 1);
});

test('actualizarMar: si falla solo el periodo pico, se guarda sin él', async () => {
  const d = carpeta();
  const r = await actualizarMar(catalogo, d, { ahora: T, ...buenas, cargarPico: falla });
  assert.equal(r.conPico, false);
  assert.equal(leerCopia(d, 'yuyos').horas[0].tpPico, null);
});

test('el sitio publica las copias del mar', () => {
  const raiz = carpeta();
  fs.mkdirSync(path.join(raiz, 'site'), { recursive: true });
  fs.mkdirSync(path.join(raiz, 'data', 'mar'), { recursive: true });
  fs.writeFileSync(path.join(raiz, 'site', 'index.html'), 'x');
  fs.writeFileSync(path.join(raiz, 'data', 'mar', 'yuyos.json'), '{"a":1}');
  fs.writeFileSync(path.join(raiz, 'data', 'mar', 'yuyos.json.tmp'), 'a medias');
  armarSitio(raiz);
  assert.deepEqual(fs.readdirSync(path.join(raiz, '_site', 'data', 'mar')), ['yuyos.json']);
});

test('script de la VPS: consulta sin bloquear el DHN y arma el sitio con su mismo candado', () => {
  const sh = leer('../deploy/vps/actualizar-mar.sh');
  assert.match(sh, /node job\/run-mar\.js/);
  assert.match(sh, /flock -w 120 \/tmp\/boletin-olas\.lock [^\n]*scripts\/build-site\.mjs/);
  assert.ok(sh.indexOf('job/run-mar.js') < sh.indexOf('/tmp/boletin-olas.lock'));
});

test('en local, las copias del mar se piden a la VPS como los demás datos', () => {
  const fuente = leer('../scripts/serve.mjs');
  const regla = new Function(`return ${fuente.match(/const esDeServidor = (.*);\n/)[1]}`)();
  assert.equal(regla('/data/mar/santa-maria-del-mar.json'), true);
  assert.equal(regla('/data/mar/../x.json'), false);
  assert.equal(regla('/data/dhn.json'), true);
});

test('sin ninguna copia, el pie no inventa una hora del mar', () => {
  assert.match(leer('../site/js/app.js'), /\$\{marMs !== null \? ` · Mar consultado: /);
});

test('un servidor colgado no deja la página en "Consultando…"', () => {
  assert.match(leer('../site/js/app.js'), /fetch\(url, \{ cache: 'no-store', signal: AbortSignal\.timeout\(20_000\) \}\)/);
});

test('las recargas automáticas por datos antiguos no borran la pantalla', () => {
  const app = leer('../site/js/app.js');
  assert.match(app, /if \(!estado\.selector && !silencioso\)/);
  assert.equal(app.match(/iniciar\(\{ silencioso: true \}\)/g)?.length, 2);
});
