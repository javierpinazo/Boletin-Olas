// El 30/11/2026 la app seguía en el 51-26: el 52-26 escribe "N.° 52-26" y redacta distinto. Fixture: página real.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { separarItems } from '../job/html.js';
import { parseAviso, parsearLinea, numeroDeTitulo, AvisoNoEntendido } from '../job/parse-aviso.js';
import { construirDhn } from '../job/construir-dhn.js';
import { tramoParaPlaya, nivelEn, evaluarPlayaDia, resumenOleajeDia } from '../site/js/score.js';
import { diaDeOleaje } from '../site/js/oleaje-dia.js';

const leer = (r) => fs.readFileSync(new URL(r, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const pagina = leer('./fixtures/aviso-52-26.html');
const items = separarItems(pagina);
const config = JSON.parse(leer('../site/config.json'));
const { playas } = JSON.parse(leer('../site/playas.json'));
const playa = (id) => playas.find((p) => p.id === id);
// [mes-día, hora, nivel] de cada cambio.
const cambios = (tramo) => tramo.linea.map((p) => [p.desde.slice(5, 10), Number(p.desde.slice(11, 13)), p.nivel]);

test('número del aviso: "N.° 52-26" y las formas anteriores', () => {
  for (const [titulo, numero] of [
    ['AVISO ESPECIAL DE OLEAJE N.° 52-26 (Válido…)', '52-26'], ['AVISO ESPECIAL DE OLEAJE N.º 52-26', '52-26'],
    ['AVISO ESPECIAL DE OLEAJE NRO. 51-26', '51-26'], ['Aviso N° 45-25', '45-25'], ['Aviso Nro. 25 - 26', '25-26'],
  ]) assert.equal(numeroDeTitulo(titulo)?.numero, numero, titulo);
});

test('52-26: validez, emisión y las tres líneas de tiempo, como dice el texto', () => {
  const a = parseAviso(items[0]);
  assert.deepEqual([a.numero, a.emitidoEn, a.validoDesde, a.validoHasta], ['52-26', '2026-11-28', '2026-11-28', '2026-12-04']);
  assert.deepEqual(a.tramos.map((t) => [t.desde, t.hasta, t.desdeExclusivo]), [
    ['tumbes', 'salaverry', false], ['salaverry', 'san juan de marcona', true], ['san juan de marcona', 'tacna', true],
  ]);
  assert.deepEqual(cambios(a.tramos[0]), [
    ['11-28', 0, 'ligero'], ['11-30', 12, 'moderado'], ['11-30', 18, 'fuerte'], ['12-01', 6, 'moderado'], ['12-03', 6, 'ligero'],
  ]);
  // Lima y Callao: episodios de fuerte de la tarde del 1 a la madrugada del 2; luego vuelve a moderado.
  assert.deepEqual(cambios(a.tramos[1]), [
    ['11-28', 0, 'moderado'], ['11-29', 6, 'ligero'], ['12-01', 0, 'moderado'], ['12-01', 12, 'fuerte'], ['12-02', 6, 'moderado'], ['12-03', 0, 'ligero'],
  ]);
  assert.deepEqual(cambios(a.tramos[2]), [
    ['11-28', 0, 'moderado'], ['11-29', 6, 'ligero'], ['12-02', 6, 'moderado'], ['12-03', 6, 'ligero'],
  ]);
});

test('52-26 en playas de Lima: fuerte desde las 12 h del 1/12 (rojo en los cinco deportes)', async () => {
  const { DEPORTES, IDS } = await import('../site/js/sports.js');
  const a = parseAviso(items[0]);
  for (const id of ['yuyos', 'la-punta', 'punta-hermosa', 'ancon', 'cerro-azul', 'pucusana']) {
    const t = tramoParaPlaya(playa(id), a);
    assert.equal(nivelEn(t, a, '2026-12-01T11:00:00-05:00'), 'moderado', id);
    assert.equal(nivelEn(t, a, '2026-12-01T12:00:00-05:00'), 'fuerte', id);
    assert.equal(nivelEn(t, a, '2026-12-02T05:00:00-05:00'), 'fuerte', id);
    assert.equal(nivelEn(t, a, '2026-12-02T06:00:00-05:00'), 'moderado', id);
  }
  const horas = [11, 12, 13].map((h) => ({ hora: `2026-12-01T${h}:00`, hs: 0.4, tp: 8, tpPico: 14, dirOla: 240, vientoKmh: 8, dirViento: 240, rafagaKmh: 12 }));
  const dhn = { generadoEn: '2026-12-01T14:00:00Z', parseError: false, aviso: a };
  for (const id of IDS) {
    const r = evaluarPlayaDia({ playa: playa('punta-hermosa'), horasCrudas: horas, aviso: a, dhn, ahoraMs: Date.parse('2026-12-01T15:00:00Z'), config, perfil: DEPORTES[id], mareas: [] });
    assert.deepEqual(r.horas.slice(1).map((h) => h.color), ['rojo', 'rojo'], id);
  }
});

// ---------- Redacción nueva: nada se adivina ----------

test('una hora sin día toma el último día mencionado, no la fecha de emisión', () => {
  const l = parsearLinea('Persiste el oleaje ligero. Desde la madrugada del lunes 30 se prevé oleaje, incrementándose a moderado durante la tarde.', '2026-11-28');
  assert.deepEqual(l.map((p) => p.desde.slice(5, 13)), ['11-28T00', '11-30T12']);
});

test('redacción nueva dudosa: se rechaza en vez de adivinar', () => {
  for (const [nombre, texto] of [
    ['nivel sin momento', 'Persiste el oleaje ligero, durante la tarde nada; luego moderado y alcanzando fuerte.'],
    ['hora sin ningún día mencionado', 'Persiste el oleaje ligero, incrementándose a moderado durante la tarde.'],
    ['rango sin final entendible', 'Persiste el oleaje ligero, con episodios de fuerte intensidad entre la tarde del martes 1 y nuevo aviso.'],
  ]) assert.throws(() => parsearLinea(texto, '2026-11-28'), AvisoNoEntendido, nombre);
});

// ---------- Protección: un aviso nuevo ilegible nunca pasa en silencio ----------

const tsunami = leer('./fixtures/tsunami.html');
const item = (id, titulo, cuerpo = 'texto') => `<div class="position-relative"><a href="x/pdf-aviso-especial/${id}"></a><div class="accordion-title">${titulo}</div><div class="accordion-content">${cuerpo}</div></div>`;
const ahora = new Date('2026-11-30T23:00:00Z');
const previo = { aviso: parseAviso(items[1]), vistos: {} };
const construir = (htmlAvisos) => construirDhn({ htmlAvisos, htmlTsunami: tsunami, previo, ahora });

test('construirDhn: elige el 52-26', () => {
  const d = construir(pagina);
  assert.deepEqual([d.aviso.numero, d.parseError], ['52-26', false]);
});

test('construirDhn: un aviso más nuevo sin número reconocible se marca como ilegible', () => {
  const nuevo = item(5999, 'AVISO ESPECIAL DE OLEAJE EXTRAORDINARIO (Válido del 05 al 08 de diciembre del 2026)', 'Se prevé oleaje fuerte.');
  const d = construir(nuevo + pagina);
  assert.equal(d.parseError, true);
  assert.match(d.avisoCrudo.titulo, /EXTRAORDINARIO/);
  assert.match(d.avisoCrudo.url, /5999$/);
});

test('construirDhn: un aviso antiguo sin número no estorba', () => {
  const d = construir(pagina + item(100, 'AVISO ESPECIAL DE OLEAJE (antiguo)'));
  assert.deepEqual([d.aviso.numero, d.parseError], ['52-26', false]);
});

// ---------- El bloque "Oleaje anómalo" no puede decir "Día normal" sin respaldo ----------

const resumen = (aviso, fecha) => resumenOleajeDia({ aviso, playas: [playa('yuyos')], fecha, ventana: config.ventana });

test('diaDeOleaje: con el DHN al día y sin aviso para esa fecha, es día normal', () => {
  const viejo = previo.aviso;
  const normal = { sinDatos: false, motivo: 'sin-aviso', nivelDia: 'normal' };
  assert.deepEqual(diaDeOleaje(resumen(viejo, '2026-12-01'), 'ok'), normal);
  assert.deepEqual(diaDeOleaje(null, 'ok'), normal); // el DHN no tiene ningún aviso
});

test('diaDeOleaje: sin poder leer el DHN, o con un aviso ilegible, no es "día normal"', () => {
  const viejo = previo.aviso;
  assert.equal(diaDeOleaje(resumen(viejo, '2026-12-01'), 'obsoleto').sinDatos, true);
  assert.equal(diaDeOleaje(null, 'obsoleto').sinDatos, true);
  // Una playa que no figura en los tramos del aviso: no se sabe, no es "normal".
  assert.equal(diaDeOleaje({ grupos: [{ tramo: null, nivelMax: null }] }, 'ok').sinDatos, true);
  assert.equal(diaDeOleaje(resumen(viejo, '2026-11-28'), 'errorParseo').motivo, 'ilegible');
  assert.equal(diaDeOleaje(null, 'ausente').motivo, 'sin-datos');
  assert.deepEqual(diaDeOleaje(resumen(parseAviso(items[0]), '2026-12-01'), 'ok'), { sinDatos: false, motivo: null, nivelDia: 'fuerte' });
});

test('app.js usa esa regla y avisa que el riesgo podría ser rojo', () => {
  const app = leer('../site/js/app.js');
  assert.match(app, /diaDeOleaje\(oleaje, estadoDhn\(dhn, ahoraMs, config\.umbrales\)\)/);
  assert.match(app, /Puede emitir uno nuevo: revisa dhn\.mil\.pe antes de salir/);
  assert.match(app, /el riesgo real podría ser rojo/);
  assert.match(leer('../site/sw.js'), /const VERSION = 'olas-v\d+';/);
  assert.match(leer('../site/sw.js'), /'\.\/js\/oleaje-dia\.js'/);
});

// ---------- Lectura del DHN cada hora ----------

test('la lectura horaria lee solo el DHN (temperatura y grifos siguen con la diaria)', () => {
  assert.match(leer('../deploy/vps/actualizar.sh'), /node job\/run\.js "\$@"/);
  const run = leer('../job/run.js');
  const corte = run.indexOf("if (process.argv.includes('--solo-dhn')) {");
  assert.ok(corte > run.indexOf('fs.writeFileSync(DESTINO'), 'primero se escribe dhn.json');
  assert.ok(corte < run.indexOf('await escribirTempMar'), 'y se corta antes de lo demás');
});
