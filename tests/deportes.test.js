// Semáforo por deporte: límites exactos de cada perfil (spec 2026-11-29-multideporte).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DEPORTES, IDS, POR_DEFECTO, KN, aNudos } from '../site/js/sports.js';
import { evaluarHora, evaluarPlayaDia, describirSinBloque, estadoDia } from '../site/js/score.js';

const leer = (r) => fs.readFileSync(new URL(r, import.meta.url), 'utf8');
const config = JSON.parse(leer('../site/config.json'));
const { playas } = JSON.parse(leer('../site/playas.json'));
const playa = (id) => playas.find((p) => p.id === id);

const kn = (n) => n * KN;
const MAR = 240; // viento desde el mar (la playa mira a 240°)
const TIERRA = 60; // de tierra

// Un dato que sale verde en cada deporte.
const IDEAL = {
  sup: { hs: 0.4, tp: 8, vientoKmh: 8, dirViento: MAR, rafagaKmh: 12 },
  surf: { hs: 1.5, tp: 9, tpPico: 14, vientoKmh: kn(5), dirViento: MAR, rafagaKmh: 15 },
  viento: { hs: 1.5, tp: 8, vientoKmh: kn(18), dirViento: MAR, rafagaKmh: kn(24) },
  buceo: { hs: 0.5, tp: 8, vientoKmh: kn(5), dirViento: MAR, rafagaKmh: 15 },
  nado: { hs: 0.4, tp: 8, vientoKmh: 8, dirViento: MAR, rafagaKmh: 12 },
};
const MAREAS = [{ tipo: 'bajamar', hora: 10, nivel: -0.2 }];

const evaluar = (deporte, dato = {}, extra = {}) => evaluarHora(
  { hora: '2026-10-09T10:00', ...IDEAL[deporte], ...dato },
  { umbrales: { ...config.umbrales, ...DEPORTES[deporte].umbrales }, perfil: DEPORTES[deporte], nivelDhn: 'normal', estado: 'ok', orientacion: 240, mareas: MAREAS, ...extra },
);
const casos = (deporte, lista, aDato, extra) => {
  for (const [valor, esperado] of lista) assert.equal(evaluar(deporte, aDato(valor), extra).color, esperado, `${deporte}: ${valor}`);
};

test('perfiles: cinco deportes, SUP por defecto con los umbrales de config.json', () => {
  assert.deepEqual(IDS, ['sup', 'surf', 'viento', 'buceo', 'nado']);
  assert.equal(POR_DEFECTO, 'sup');
  for (const k of ['altura', 'periodo', 'viento', 'rafagas', 'terral']) assert.deepEqual(DEPORTES.sup.umbrales[k], config.umbrales[k], k);
  assert.equal(aNudos(25.93), 14);
});

test('el dato ideal de cada deporte sale verde', () => {
  for (const id of IDS) assert.equal(evaluar(id).color, 'verde', `${id}: ${JSON.stringify(evaluar(id).razones)}`);
});

test('surf: ola', () => {
  casos('surf', [[0.69, 'rojo'], [0.7, 'amarillo'], [0.99, 'amarillo'], [1, 'verde'], [2.5, 'verde'], [2.51, 'amarillo'], [3, 'amarillo'], [3.01, 'rojo']], (hs) => ({ hs }));
});

test('surf: periodo pico', () => {
  casos('surf', [[12.1, 'verde'], [12, 'amarillo'], [6, 'amarillo']], (tpPico) => ({ tpPico }));
  const sinPico = evaluar('surf', { tpPico: null, tp: 13 });
  assert.equal(sinPico.color, 'verde');
  assert.match(sinPico.razones.find((r) => r.factor === 'periodo').texto, /promedio/);
});

test('surf: viento de tierra y de otro lado; las ráfagas no cuentan', () => {
  casos('surf', [[15, 'verde'], [16, 'amarillo'], [20, 'amarillo'], [21, 'rojo']], (v) => ({ vientoKmh: kn(v), dirViento: TIERRA }));
  casos('surf', [[8, 'verde'], [9, 'amarillo'], [15, 'amarillo'], [16, 'rojo']], (v) => ({ vientoKmh: kn(v), dirViento: MAR }));
  assert.equal(evaluar('surf', { rafagaKmh: 90 }).color, 'verde');
});

test('viento: rango de nudos y viento de tierra en rojo', () => {
  casos('viento', [[9.9, 'rojo'], [10, 'amarillo'], [13.9, 'amarillo'], [14, 'verde'], [25, 'verde'], [25.1, 'amarillo'], [30, 'amarillo'], [30.1, 'rojo']],
    (v) => ({ vientoKmh: kn(v), rafagaKmh: kn(v * 1.2) }));
  assert.equal(evaluar('viento', { dirViento: TIERRA }).color, 'rojo');
});

test('viento: ráfagas por proporción y por máximo; ola y periodo no cuentan', () => {
  casos('viento', [[34, 'verde'], [35, 'amarillo'], [40, 'amarillo'], [40.1, 'rojo']], (g) => ({ vientoKmh: kn(20), rafagaKmh: kn(g) }));
  casos('viento', [[35, 'verde'], [36, 'amarillo'], [40, 'amarillo'], [41, 'rojo']], (g) => ({ vientoKmh: kn(25), rafagaKmh: kn(g) }));
  assert.equal(evaluar('viento', { rafagaKmh: null }).color, 'amarillo');
  assert.equal(evaluar('viento', { hs: null, tp: null }).color, 'verde');
  assert.equal(evaluar('viento', { hs: 4, tp: 18 }).color, 'verde');
});

test('buceo: ola', () => {
  casos('buceo', [[0.99, 'verde'], [1, 'amarillo'], [1.5, 'amarillo'], [1.51, 'rojo']], (hs) => ({ hs }));
});

test('buceo: verde hasta 2 h antes o después de una bajamar', () => {
  const a = (h) => ({ hora: `2026-10-09T${String(h).padStart(2, '0')}:00` });
  casos('buceo', [[8, 'verde'], [12, 'verde'], [7, 'amarillo'], [13, 'amarillo']], a);
  assert.equal(evaluar('buceo', {}, { mareas: [] }).color, 'amarillo');
  assert.equal(evaluar('buceo', {}, { mareas: undefined }).color, 'amarillo');
  casos('buceo', [[8, 'verde'], [18, 'verde'], [14, 'amarillo']], a, { mareas: [...MAREAS, { tipo: 'bajamar', hora: 17, nivel: -0.1 }] });
});

test('buceo: viento', () => {
  casos('buceo', [[12, 'verde'], [13, 'amarillo'], [18, 'amarillo'], [19, 'rojo']], (v) => ({ vientoKmh: kn(v), dirViento: MAR }));
  casos('buceo', [[8, 'verde'], [9, 'amarillo'], [12, 'amarillo'], [13, 'rojo']], (v) => ({ vientoKmh: kn(v), dirViento: TIERRA }));
});

test('nado: ola y viento', () => {
  casos('nado', [[0.8, 'verde'], [0.9, 'amarillo'], [1, 'amarillo'], [1.01, 'rojo']], (hs) => ({ hs }));
  casos('nado', [[18.5, 'verde'], [19, 'amarillo'], [27.7, 'amarillo'], [28, 'rojo']], (v) => ({ vientoKmh: v }));
  casos('nado', [[8, 'verde'], [9, 'amarillo'], [16, 'rojo']], (v) => ({ vientoKmh: v, dirViento: TIERRA }));
});

test('seguridad común: tsunami y DHN valen para todos los deportes', () => {
  for (const id of IDS) {
    assert.equal(evaluar(id, {}, { tsunamiAlerta: true }).color, 'rojo', id);
    assert.equal(evaluar(id, {}, { nivelDhn: 'fuerte' }).color, 'rojo', id);
    assert.equal(evaluar(id, {}, { nivelDhn: 'moderado' }).color, 'amarillo', id);
    assert.equal(evaluar(id, {}, { estado: 'ausente' }).color, 'amarillo', id);
  }
});

test('textos: SUP habla en km/h y los demás en nudos', () => {
  const viento = (id) => evaluar(id).razones.find((r) => r.factor === 'viento').texto;
  assert.match(viento('sup'), /km\/h/);
  for (const id of ['surf', 'viento', 'buceo', 'nado']) assert.match(viento(id), /nudos/, id);
});

test('playa sin orientación no falla en ningún deporte', () => {
  for (const id of IDS) assert.ok(['verde', 'amarillo', 'rojo'].includes(evaluar(id, { dirViento: 90 }, { orientacion: undefined }).color), id);
});

// ---------- Día completo ----------

const FECHA = '2026-10-09';
const dhn = { generadoEn: `${FECHA}T10:31:00Z`, parseError: false };
const aviso = {
  numero: '1-26', emitidoEn: FECHA, validoDesde: FECHA, validoHasta: '2026-10-12',
  tramos: [{ nombre: 'Centro', desde: 'chancay', hasta: 'san juan de marcona', desdeExclusivo: true, linea: [{ nivel: 'normal', desde: `${FECHA}T00:00:00-05:00` }] }],
};
const ahoraMs = Date.parse(`${FECHA}T11:00:00Z`);
// Ola de frente a Punta Hermosa (240°).
const dia = (extra) => [10, 11, 12].map((h) => ({ hora: `${FECHA}T${h}:00`, hs: 2, tp: 10, tpPico: 14, dirOla: 240, vientoKmh: 10, dirViento: 240, rafagaKmh: 14, ...extra }));
const delDia = (deporte, p, extra = {}, mas = {}) => evaluarPlayaDia({
  playa: p, horasCrudas: dia(extra), aviso, dhn: { ...dhn, aviso }, ahoraMs, config, perfil: DEPORTES[deporte], mareas: MAREAS, ...mas,
});

test('los factores de la zona de remo solo valen para SUP y Nado', () => {
  const p = { ...playa('punta-hermosa'), factorViento: 0.5 };
  for (const id of ['sup', 'nado']) {
    const r = delDia(id, p);
    assert.equal(r.horas[0].dato.hs, 0.62, id);
    assert.equal(r.horas[0].dato.vientoKmh, 5, id);
  }
  for (const id of ['surf', 'viento', 'buceo']) {
    const r = delDia(id, p);
    assert.equal(r.horas[0].dato.hs, 2, id);
    assert.equal(r.horas[0].dato.vientoKmh, 10, id);
    assert.equal(r.factorOla, 1);
    assert.equal(r.factorViento, 1);
  }
  assert.equal(delDia('surf', playa('yuyos'), { dirOla: 225 }).horas[0].dato.hs, 2);
});

test('sin bloque: fuera de SUP y Nado se nombra el factor que limita', () => {
  const r = delDia('surf', playa('punta-hermosa'), { hs: 0.4 });
  assert.equal(r.bloque, null);
  assert.equal(r.grado, null);
  assert.equal(r.causa, 'Olas de 0,4 m, muy poca ola');
  assert.deepEqual(describirSinBloque(r.grado, r.limitante), { color: 'rojo', titulo: 'Poca ola', chip: 'Poca ola' });
  const d = estadoDia([r]);
  assert.equal(d.tipo, 'ninguna');
  assert.equal(d.limitante.corto, 'Poca ola');
  const t = delDia('surf', playa('punta-hermosa'), { hs: 0.4 }, { tsunamiAlerta: true });
  assert.equal(describirSinBloque(t.grado, t.limitante).titulo, 'Tsunami');
});

test('un día bueno de cada deporte tiene bloque verde', () => {
  for (const id of IDS) {
    const r = delDia(id, playa('punta-hermosa'), IDEAL[id]);
    assert.equal(r.color, 'verde', `${id}: ${r.motivo}`);
    assert.ok(r.bloque, id);
  }
});
