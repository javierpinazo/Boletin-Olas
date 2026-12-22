import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { bloquesDeTexto } from '../job/pdf-texto.js';
import { leerTabla, listarBoletines, construirOrilla, escribirOrilla, bajar, URL_BUSQUEDA } from '../job/orilla.js';
import { estacionesCercanas } from '../site/js/orilla.js';

// PDF con la misma forma que el boletín: cada celda en su bloque BT…ET, con el interletrado de LaTeX.
const celda = (s) => `BT\n/F64 9.9 Tf 76.8 291.9 Td [${s}]TJ\nET\n`;
const FILAS = [
  ['(T)120(umbes)', '(03,64)]TJ/F33 6.9 Tf 24.9 3.6 Td [(\\016)]TJ 4.5 -3.6 Td [(S)-278(80,61)]TJ 34.3 3.6 Td [(\\016)]TJ 4.5 -3.6 Td [(W)', '(31,3)', '(+4,7)'],
  ['(San)-278(Jos)]TJ 1 0 Td [(\\264)]TJ 1 0 Td [(e)', '(06,77)]TJ [(\\016)]TJ [(S)-278(79,97)]TJ [(\\016)]TJ [(W)', '(\\0501\\051)'],
  ['(Callao)', '(12,07)]TJ [(\\016)]TJ [(S)-278(77,16)]TJ [(\\016)]TJ [(W)', '(25,0)', '(+9,7)'],
  ['(Chala)', '(15,85)]TJ [(\\016)]TJ [(S)-278(74,23)]TJ [(\\016)]TJ [(W)', '(23,3)'],
  ['(Ilo)', '(17,64)]TJ [(\\016)]TJ [(S)-278(71,35)]TJ [(\\016)]TJ [(W)', '(23,3)', '(-0,2)'],
];
function pdf(fecha = '(03)-278(de)-278(diciembre)-278(de)-278(2026)', filas = FILAS) {
  const pagina = celda(`(T)120(ab)20(la)-278(1.)-278(Promedio)-278(diario)-278(par)10(a)-278(el)-278]TJ 0 -11 Td [${fecha}(.)-278(Climatolog)`) + filas.flat().map(celda).join('');
  const z = zlib.deflateSync(Buffer.from(pagina, 'latin1'));
  return Buffer.concat([Buffer.from(`%PDF-1.5\n4 0 obj << /Length ${z.length} /Filter /FlateDecode >> stream\n`), z, Buffer.from('\nendstream endobj')]);
}

const API = 'https://repositorio.imarpe.gob.pe/server/api';
const objeto = (n, anio) => ({ _embedded: { indexableObject: {
  metadata: { 'dc.title': [{ value: `Boletín Diario Oceanográfico vol. 13 N° ${n}, ${anio}` }], 'dc.identifier.uri': [{ value: `https://hdl.handle.net/x/${n}` }] },
  _links: { bundles: { href: `${API}/b/${n}` } } } } });
const busqueda = (...objetos) => ({ _embedded: { searchResult: { _embedded: { objects: objetos } } } });

// Servidor simulado: `pdfs` es { número: Buffer }. Anota lo pedido.
function servidor(objetos, pdfs) {
  const pedidas = [];
  const pedir = async (url) => {
    pedidas.push(url);
    if (url === URL_BUSQUEDA) return Buffer.from(JSON.stringify(busqueda(...objetos)));
    const n = url.split('/').pop();
    if (url.includes('/b/')) return Buffer.from(JSON.stringify({ _embedded: { bundles: [{ name: 'LICENSE' }, { name: 'ORIGINAL', _links: { bitstreams: { href: `${API}/f/${n}` } } }] } }));
    if (url.includes('/f/')) return Buffer.from(JSON.stringify({ _embedded: { bitstreams: [{ name: 'BDO.pdf', _links: { content: { href: `${API}/c/${n}` } } }] } }));
    return pdfs[n];
  };
  return { pedir, pedidas, pdfsPedidos: () => pedidas.filter((u) => u.includes('/c/')).length };
}
const AHORA = new Date('2026-12-10T15:00:00Z');

test('leerTabla: fecha, estaciones, sin dato y sin anomalía', () => {
  const t = leerTabla(bloquesDeTexto(pdf()));
  assert.equal(t.fecha, '2026-12-03');
  assert.deepEqual(Object.entries(t.estaciones).map(([id, e]) => [id, e.temp, e.anomalia]),
    [['tumbes', 31.3, 4.7], ['callao', 25, 9.7], ['chala', 23.3, null], ['ilo', 23.3, -0.2]]);
  assert.deepEqual(t.estaciones.callao, { nombre: 'Callao', lat: -12.07, lon: -77.16, temp: 25, anomalia: 9.7 });
});

test('leerTabla: una temperatura imposible se descarta y sin tabla se lanza', () => {
  const absurda = leerTabla(bloquesDeTexto(pdf(undefined, [FILAS[0], ['(Callao)', FILAS[2][1], '(52,0)', '(+9,7)']])));
  assert.deepEqual(Object.keys(absurda.estaciones), ['tumbes']);
  assert.throws(() => leerTabla(bloquesDeTexto(pdf(undefined, []))), /no encontré la tabla/);
  assert.throws(() => bloquesDeTexto(Buffer.from('<html>mantenimiento</html>')), /No es un PDF/);
});

test('listarBoletines: ordena por número y año, no por la fecha del registro, e ignora otros documentos', () => {
  const otro = objeto(1, 2026);
  otro._embedded.indexableObject.metadata['dc.title'][0].value = 'Boletín Semanal Oceanográfico N° 9, 2026';
  assert.deepEqual(listarBoletines(busqueda(objeto(331, 2025), objeto(337, 2026), otro, objeto(338, 2026))).map((b) => b.orden), [2026338, 2026337, 2025331]);
  assert.deepEqual(listarBoletines({}), []);
});

test('construirOrilla: sin boletín nuevo no vuelve a bajar el PDF', async () => {
  const s = servidor([objeto(338, 2026)], { 338: pdf() });
  const uno = await construirOrilla({ ahora: AHORA, pedir: s.pedir });
  assert.equal(uno.fecha, '2026-12-03');
  assert.equal(uno.url, 'https://hdl.handle.net/x/338');
  const despues = new Date(AHORA.getTime() + 864e5);
  const dos = await construirOrilla({ ahora: despues, pedir: s.pedir, previo: uno });
  assert.equal(s.pdfsPedidos(), 1);
  assert.deepEqual(dos, { ...uno, consultadoEn: despues.toISOString() });
});

test('construirOrilla: si el más nuevo no se entiende o trae una fecha dudosa, usa el anterior', async () => {
  const futuro = pdf('(03)-278(de)-278(diciembre)-278(de)-278(2027)');
  for (const malo of [Buffer.from('%PDF-1.5 vacío'), futuro]) {
    const s = servidor([objeto(338, 2026), objeto(337, 2026)], { 338: malo, 337: pdf('(02)-278(de)-278(diciembre)-278(de)-278(2026)') });
    assert.equal((await construirOrilla({ ahora: AHORA, pedir: s.pedir })).fecha, '2026-12-02');
  }
});

test('escribirOrilla: pregunta cada 3 h y un fallo conserva lo anterior', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orilla-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const destino = path.join(dir, 'orilla.json');
  const s = servidor([objeto(338, 2026)], { 338: pdf() });
  const mas = (h) => new Date(AHORA.getTime() + h * 3600_000);
  assert.equal(await escribirOrilla(destino, { ahora: AHORA, pedir: s.pedir }), 'actualizado');
  const antes = fs.readFileSync(destino, 'utf8');
  const n = s.pedidas.length;
  assert.equal(await escribirOrilla(destino, { ahora: mas(2), pedir: s.pedir }), 'reciente');
  assert.equal(s.pedidas.length, n);
  assert.equal(await escribirOrilla(destino, { ahora: mas(3), pedir: async () => { throw new Error('caído'); } }), 'fallo');
  assert.equal(fs.readFileSync(destino, 'utf8'), antes);
  assert.equal(await escribirOrilla(destino, { ahora: mas(3), pedir: s.pedir }), 'actualizado');
  assert.equal(s.pedidas.length, n + 1); // sin boletín nuevo, solo la búsqueda
  assert.deepEqual(fs.readdirSync(dir), ['orilla.json']); // sin temporales
});

test('bajar: solo habla con el repositorio de IMARPE y por https', async () => {
  await assert.rejects(bajar('https://example.com/x'), /dirección inesperada/);
  await assert.rejects(bajar('http://repositorio.imarpe.gob.pe/x'), /dirección inesperada/);
});

test('estacionesCercanas: agrupa por estación, hasta 30 km y 15 días', () => {
  const orilla = { fecha: '2026-12-03', estaciones: {
    callao: { nombre: 'Callao', lat: -12.07, lon: -77.16, temp: 25 }, pisco: { nombre: 'Pisco', lat: -13.71, lon: -76.22, temp: 26.4 } } };
  const { playas } = JSON.parse(fs.readFileSync(new URL('../site/playas.json', import.meta.url), 'utf8'));
  const de = (...ids) => playas.filter((p) => ids.includes(p.id));
  const ahora = AHORA.getTime();
  assert.deepEqual(estacionesCercanas(de('yuyos', 'la-punta', 'punta-hermosa', 'el-chaco'), orilla, ahora).map((e) => [e.nombre, e.temp, e.dias, e.playas.length]),
    [['Callao', 25, 7, 2], ['Pisco', 26.4, 7, 1]]);
  assert.deepEqual(estacionesCercanas(de('punta-hermosa'), orilla, ahora), []);
  assert.deepEqual(estacionesCercanas(de('yuyos'), orilla, ahora + 9 * 864e5), []);
  assert.deepEqual(estacionesCercanas(de('yuyos'), null, ahora), []);
});
