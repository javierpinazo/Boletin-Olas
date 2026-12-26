// Horarios de los resúmenes: desde qué hora y hasta qué hora se puede entrar al mar.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { tramosAptos, tramosNoAptos, textoTramo, textoTramos, fraseTramo, tramosOleajeFuerte } from '../site/js/tramos.js';
import { evaluarPlayaDia, resumenOleajeDia } from '../site/js/score.js';

// "VVAAR" desde las 6 h: una letra por hora (Verde, Amarillo, Rojo).
const COLOR = { V: 'verde', A: 'amarillo', R: 'rojo' };
const horas = (letras, desde = 6) => [...letras].map((c, i) => ({
  hora: `2026-12-25T${String(desde + i).padStart(2, '0')}:00`, color: COLOR[c], nivelDhn: 'normal',
  razones: c === 'R' ? [{ factor: 'viento', color: 'rojo', corto: 'Mucho viento' }] : [],
}));
const corto = (ts) => ts.map((t) => `${t.color[0]}${t.desde}-${t.hasta}`).join(' ');

test('tramosAptos: todos los tramos de 2 h o más, no solo el más largo', () => {
  assert.equal(corto(tramosAptos(horas('VVVVRRRRRRAAA'), 2)), 'v6-10 a16-19');
  assert.equal(corto(tramosAptos(horas('RRRRRRRRRRRRR'), 2)), '');
  assert.equal(corto(tramosAptos([], 2)), '');
});

test('tramosAptos: una hora suelta no es un tramo; una verde suelta entre amarillas cuenta como amarilla', () => {
  assert.equal(corto(tramosAptos(horas('VRAAR'), 2)), 'a8-10');
  assert.equal(corto(tramosAptos(horas('AVARR'), 2)), 'a6-9');
  assert.equal(corto(tramosAptos(horas('VVAAA'), 2)), 'v6-8 a8-11');
  assert.equal(corto(tramosAptos(horas('VVVAR'), 2)), 'v6-9');
});

test('textoTramo: "Desde", "Hasta" o el rango, según las horas que quedan', () => {
  const jornada = { desde: 6, hasta: 19 };
  assert.equal(textoTramo({ desde: 15, hasta: 19 }, jornada), 'Desde las 15 h');
  assert.equal(textoTramo({ desde: 6, hasta: 10 }, jornada), 'Hasta las 10 h');
  assert.equal(textoTramo({ desde: 9, hasta: 12 }, jornada), '9–12 h');
  assert.equal(textoTramo({ desde: 6, hasta: 19 }, jornada), '6–19 h');
});

test('fraseTramo: dentro de una oración; vacía si dura todo lo que queda', () => {
  const jornada = { desde: 6, hasta: 19 };
  assert.equal(fraseTramo({ desde: 15, hasta: 19 }, jornada), 'desde las 15 h');
  assert.equal(fraseTramo({ desde: 6, hasta: 10 }, jornada), 'hasta las 10 h');
  assert.equal(fraseTramo({ desde: 9, hasta: 12 }, jornada), 'de 9 a 12 h');
  assert.equal(fraseTramo({ desde: 6, hasta: 19 }, jornada), '');
});

test('tramosNoAptos: qué lo impide en cada tramo rojo; el tsunami y el oleaje fuerte del DHN van primero', () => {
  const hs = horas('RRRAARR');
  hs[0].razones.push({ factor: 'dhn', color: 'rojo', corto: 'Aviso DHN' });
  hs[1].razones.push({ factor: 'dhn', color: 'rojo', corto: 'Aviso DHN' });
  assert.deepEqual(tramosNoAptos(hs), [
    { desde: 6, hasta: 8, motivo: 'oleaje fuerte (DHN)' },
    { desde: 8, hasta: 9, motivo: 'mucho viento' },
    { desde: 11, hasta: 13, motivo: 'mucho viento' },
  ]);
  hs[0].razones.push({ factor: 'tsunami', color: 'rojo', corto: 'Tsunami' });
  assert.equal(tramosNoAptos(hs)[0].motivo, 'alerta de tsunami');
});

test('tramosOleajeFuerte: junta las horas fuertes de todas las playas y dice si no son todas', () => {
  const con = (niveles) => ({ horas: horas('A'.repeat(niveles.length)).map((h, i) => ({ ...h, nivelDhn: niveles[i] })) });
  const a = con(['fuerte', 'fuerte', 'ligero', 'ligero']);
  const b = con(['muy fuerte', 'fuerte', 'fuerte', 'ligero']);
  assert.deepEqual(tramosOleajeFuerte([a, a]), { texto: 'hasta las 8 h', todas: true });
  assert.deepEqual(tramosOleajeFuerte([a, b]), { texto: 'hasta las 9 h', todas: false });
  assert.deepEqual(tramosOleajeFuerte([con(['fuerte', 'fuerte'])]), { texto: '', todas: true });
  assert.deepEqual(tramosOleajeFuerte([{ horas: [] }, a]), { texto: 'hasta las 8 h', todas: true }, 'una playa sin datos no cuenta');
});

// ---------- Con el aviso 56-26, el 25 de diciembre ----------

const leer = (r) => JSON.parse(fs.readFileSync(new URL(r, import.meta.url), 'utf8'));
const config = leer('../site/config.json');
const playas = leer('../site/playas.json').playas.filter((p) => p.id === 'punta-hermosa');
const aviso = {
  validoHasta: '2026-12-26',
  tramos: [{
    nombre: 'Litoral Centro', desde: 'salaverry', hasta: 'san juan de marcona', desdeExclusivo: true,
    linea: [{ nivel: 'fuerte', desde: '2026-12-24T00:00:00-05:00' }, { nivel: 'ligero', desde: '2026-12-25T12:00:00-05:00' }],
  }],
};
const oleaje = (desdeHora) => resumenOleajeDia({ aviso, playas, fecha: '2026-12-25', ventana: config.ventana, desdeHora }).grupos[0];

test('resumenOleajeDia: solo cuentan las horas que quedan', () => {
  assert.equal(oleaje(undefined).texto, 'Alto hasta las 12 h, luego Leve');
  assert.equal(oleaje(9).nivelMax, 'fuerte');
  assert.equal(oleaje(14).nivelMax, 'ligero');
  assert.equal(oleaje(14).texto, 'Leve de 14 a 19 h');
});

test('resumenOleajeDia: pasada la ventana (o antes de que empiece) se muestra el día completo', () => {
  assert.equal(oleaje(20).texto, 'Alto hasta las 12 h, luego Leve');
  assert.equal(oleaje(3).texto, 'Alto hasta las 12 h, luego Leve');
});

const evaluar = (vientoTarde) => evaluarPlayaDia({
  playa: { ...playas[0], factorOla: 1 },
  horasCrudas: Array.from({ length: 13 }, (_, i) => ({
    hora: `2026-12-25T${String(6 + i).padStart(2, '0')}:00`, hs: 0.5, tp: 8, dirViento: 220, vientoKmh: i >= 6 ? vientoTarde : 5,
  })),
  aviso, dhn: { generadoEn: '2026-12-25T11:00:00Z', parseError: false, aviso }, ahoraMs: Date.parse('2026-12-25T06:00:00-05:00'), config,
});

test('evaluarPlayaDia: entrega los tramos aptos; con la tarde libre, "Desde las 12 h"', () => {
  assert.deepEqual(evaluar(5).tramos, [{ desde: 12, hasta: 19, color: 'verde' }]);
});

test('evaluarPlayaDia: sin tramo apto, la causa dice hasta qué hora dura el oleaje alto', () => {
  const r = evaluar(60);
  assert.deepEqual(r.tramos, []);
  assert.equal(r.causa, 'Oleaje Alto según el DHN hasta las 12 h');
});

// ---------- Cableado de la pantalla ----------

const texto = (r) => fs.readFileSync(new URL(r, import.meta.url), 'utf8');

test('la app usa los tramos y el módulo está en la caché sin conexión', () => {
  const app = texto('../site/js/app.js');
  assert.match(app, /desdeHora:/);
  assert.match(app, /tramosNoAptos\(r\.horas\)/);
  assert.match(app, /tramosOleajeFuerte\(resultados\)/);
  assert.match(texto('../site/sw.js'), /'\.\/js\/tramos\.js'/);
});

test('textoTramos: varios tramos en una línea, con símbolo solo si cambian de color', () => {
  const jornada = { desde: 6, hasta: 19 };
  const simbolos = { verde: '✔', amarillo: '⚠' };
  const v = { desde: 6, hasta: 10, color: 'verde' };
  assert.equal(textoTramos([v], jornada, simbolos), 'Hasta las 10 h');
  assert.equal(textoTramos([v, { desde: 16, hasta: 19, color: 'verde' }], jornada, simbolos), '6–10 y 16–19 h');
  assert.equal(textoTramos([v, { desde: 16, hasta: 19, color: 'amarillo' }], jornada, simbolos), '✔ 6–10 · ⚠ 16–19 h');
});
