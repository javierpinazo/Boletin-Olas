// Consultas a SENAMHI desde el navegador: localidades, red y caché.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { localidadesDe, urlPronostico, URL_AVISOS } from '../site/js/senamhi.js';
import { cargarAvisos, cargarPronosticos } from '../site/js/senamhi-cargar.js';

const leer = (r) => fs.readFileSync(new URL(r, import.meta.url), 'utf8');
const AVISOS = leer('./fixtures/senamhi-avisos.html');
const PRONO = leer('./fixtures/senamhi-pronostico.html');
const { playas, localidadesSenamhi } = JSON.parse(leer('../site/playas.json'));
const LIMA = { id: '0001', dp: '15', nombre: 'Lima Oeste / Callao' };
const ILO = { id: '0009', dp: '18', nombre: 'Ilo' };
const H = 3600_000;
const T = Date.parse('2026-12-01T12:00:00-05:00');

const memoria = () => {
  const m = new Map();
  return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
};
const responde = (html) => {
  const f = async (url, opciones) => { f.llamadas.push({ url, opciones }); return { ok: true, text: async () => html }; };
  f.llamadas = [];
  return f;
};
const sinRed = async () => { throw new TypeError('Failed to fetch'); };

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

test('catálogo: cada playa tiene la localidad de la tabla o ninguna', () => {
  const real = {};
  for (const p of playas.filter((x) => x.localidadSenamhi !== undefined)) {
    const l = localidadesSenamhi.find((x) => x.id === p.localidadSenamhi);
    assert.ok(l, `${p.id}: localidad ${p.localidadSenamhi} sin declarar`);
    (real[`${l.id}|${l.dp}|${l.nombre}`] ??= []).push(p.id);
  }
  assert.deepEqual(real, ESPERADO);
  assert.equal(localidadesSenamhi.length, Object.keys(ESPERADO).length);
  assert.deepEqual(playas.filter((x) => x.localidadSenamhi === undefined).map((p) => p.id), SIN_PRONOSTICO);
});

test('localidadesDe: sin repetir y sin las playas que no tienen', () => {
  const lista = ['yuyos', 'la-punta', 'punta-sal', 'ilo'].map((id) => playas.find((p) => p.id === id));
  assert.deepEqual(localidadesDe(lista, localidadesSenamhi).map((l) => l.id), ['0001', '0009']);
});

test('avisos: pide con plazo, sin cookies ni referrer, y guarda lo extraído', async () => {
  const a = memoria();
  const pedir = responde(AVISOS);
  const lectura = await cargarAvisos(a, { fetchFn: pedir, ahora: T });
  assert.equal(lectura.t, T);
  assert.equal(lectura.datos.length, 7);
  const [{ url, opciones }] = pedir.llamadas;
  assert.equal(url, URL_AVISOS);
  assert.equal(opciones.credentials, 'omit');
  assert.equal(opciones.referrerPolicy, 'no-referrer');
  assert.ok(opciones.signal);
  const guardado = a.m.get('cache:v1:senamhi:avisos');
  assert.doesNotMatch(guardado, /<script|AVMET_FILAS/);
});

test('avisos: 30 min sin volver a pedir; forzar vuelve a pedir', async () => {
  const a = memoria();
  const pedir = responde(AVISOS);
  await cargarAvisos(a, { fetchFn: pedir, ahora: T });
  await cargarAvisos(a, { fetchFn: pedir, ahora: T + 29 * 60_000 });
  assert.equal(pedir.llamadas.length, 1);
  await cargarAvisos(a, { fetchFn: pedir, ahora: T + 29 * 60_000, forzar: true });
  assert.equal(pedir.llamadas.length, 2);
});

test('avisos: una página de mantenimiento no pisa la lectura buena', async () => {
  const a = memoria();
  const buena = await cargarAvisos(a, { fetchFn: responde(AVISOS), ahora: T });
  const despues = await cargarAvisos(a, { fetchFn: responde('<h1>mantenimiento</h1>'), ahora: T + 2 * H });
  assert.equal(despues.t, T);
  assert.deepEqual(despues.datos, buena.datos);
});

test('avisos: sin guardada, un fallo devuelve null', async () => {
  assert.equal(await cargarAvisos(memoria(), { fetchFn: sinRed, ahora: T }), null);
  assert.equal(await cargarAvisos(memoria(), { fetchFn: async () => ({ ok: false, status: 503 }), ahora: T }), null);
});

test('almacenamiento bloqueado: se consulta y se devuelve igual', async () => {
  const roto = { getItem() { throw new Error('SecurityError'); }, setItem() { throw new Error('SecurityError'); } };
  for (const a of [undefined, roto]) {
    const lectura = await cargarAvisos(a, { fetchFn: responde(AVISOS), ahora: T });
    assert.equal(lectura.datos.length, 7);
  }
});

test('pronósticos: una localidad que falla no afecta a las otras', async () => {
  const urls = [];
  const pedir = async (url) => {
    urls.push(url);
    if (url.endsWith('0009')) throw new TypeError('Failed to fetch');
    return { ok: true, text: async () => PRONO };
  };
  const mapa = await cargarPronosticos(memoria(), [LIMA, ILO], { fetchFn: pedir, ahora: T });
  assert.equal(mapa.get('0001').datos.length, 3);
  assert.equal(mapa.get('0009'), null);
  assert.deepEqual(urls.sort(), [urlPronostico(LIMA), urlPronostico(ILO)].sort());
});
