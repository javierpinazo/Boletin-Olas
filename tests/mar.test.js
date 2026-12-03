import test from 'node:test';
import assert from 'node:assert/strict';
import { combinarHoras, horasDelDia, ahoraLima, cargarMar, cargarMarVarias, mareasDelDia, urlMar, urlViento } from '../site/js/mar.js';
import { urlPico, cargarPeriodoPico, unirPico } from '../site/js/pico.js';

const marJson = { hourly: { time: ['2026-10-09T06:00', '2026-10-09T07:00'], wave_height: [0.7, null], wave_period: [9.1, 9.0] } };
const vientoJson = { hourly: { time: ['2026-10-09T06:00', '2026-10-09T07:00'], wind_speed_10m: [5, 9], wind_direction_10m: [200, 210] } };

test('combinarHoras une por hora y conserva los nulos', () => {
  const h = combinarHoras(marJson, vientoJson);
  assert.deepEqual(h[0], {
    hora: '2026-10-09T06:00', hs: 0.7, tp: 9.1, vientoKmh: 5, dirViento: 200,
    dirOla: null, nivelMar: null, rafagaKmh: null, tempAire: null, nubes: null, solSeg: null,
    uv: null, sensacion: null, humedad: null, lluvia: null, probLluvia: null, visibilidad: null, sale: null, pone: null,
  });
  assert.equal(h[1].hs, null);
  assert.throws(() => combinarHoras({}, vientoJson), /sin datos horarios/);
});

test('urls: el viento pide además UV, sensación, humedad, lluvia, visibilidad y sol', async () => {
  const u = urlViento({ lat: 1, lon: 2 });
  for (const campo of ['uv_index', 'apparent_temperature', 'relative_humidity_2m', 'precipitation', 'precipitation_probability', 'visibility']) {
    assert.ok(u.split(/[=,&]/).includes(campo), campo);
  }
  assert.match(u, /&daily=sunrise,sunset/);
  assert.doesNotMatch(urlMar({ lat: 1, lon: 2 }), /daily=/);
  const urls = [];
  const falso = async (url) => { urls.push(url); return { ok: true, json: async () => (url.includes('marine') ? marJson : vientoJson) }; };
  await cargarMarVarias([{ lat: 1, lon: 2 }], falso);
  assert.equal(urls.filter((x) => /&daily=sunrise,sunset/.test(x)).length, 1);
});

test('combinarHoras: clima y salida y puesta del sol de cada fecha', () => {
  const viento = {
    hourly: { ...vientoJson.hourly, uv_index: [0.05, null], visibility: [1140, 800], apparent_temperature: [28.2, 28.8], relative_humidity_2m: [94, 88], precipitation: [0, 0.1], precipitation_probability: [0, 3] },
    daily: { time: ['2026-10-09'], sunrise: ['2026-10-09T05:33'], sunset: ['2026-10-09T18:21'] },
  };
  const [a, b] = combinarHoras(marJson, viento);
  assert.deepEqual([a.uv, a.visibilidad, a.sensacion, a.humedad, a.lluvia, a.probLluvia, a.sale, a.pone], [0.05, 1140, 28.2, 94, 0, 0, '05:33', '18:21']);
  assert.equal(b.uv, null);
});

test('horasDelDia: ventana [6,17) y descarta horas pasadas de hoy', () => {
  const horas = [5, 6, 10, 16, 17].map((n) => ({ hora: `2026-10-09T${String(n).padStart(2, '0')}:00` }));
  const ventana = { horaInicio: 6, horaFin: 17 };
  assert.deepEqual(horasDelDia(horas, '2026-10-09', ventana, Date.parse('2026-10-09T06:00:00Z')).map((h) => h.hora.slice(11, 13)), ['06', '10', '16']);
  // 15:30 UTC = 10:30 Lima: ya pasó la hora 06, la hora 10 sigue vigente
  assert.deepEqual(horasDelDia(horas, '2026-10-09', ventana, Date.parse('2026-10-09T15:30:00Z')).map((h) => h.hora.slice(11, 13)), ['10', '16']);
  assert.equal(ahoraLima(Date.parse('2026-10-09T03:00:00Z')), '2026-10-08T22:00');
});

test('cargarMar: error HTTP lanza', async () => {
  const falso = async () => ({ ok: false, status: 503, json: async () => ({}) });
  await assert.rejects(() => cargarMar({ lat: 0, lon: 0 }, falso), /503/);
});

test('urls: piden dirección de ola, nivel del mar y ráfagas', () => {
  assert.match(urlMar({ lat: 1, lon: 2 }), /wave_direction/);
  assert.match(urlMar({ lat: 1, lon: 2 }), /sea_level_height_msl/);
  assert.match(urlViento({ lat: 1, lon: 2 }), /wind_gusts_10m/);
});

test('combinarHoras: ráfagas, dirección de ola y nivel del mar', () => {
  const mar = { hourly: { time: ['2026-10-09T06:00'], wave_height: [1.6], wave_period: [11.8], wave_direction: [205], sea_level_height_msl: [0.7] } };
  const viento = { hourly: { time: ['2026-10-09T06:00'], wind_speed_10m: [7], wind_direction_10m: [180], wind_gusts_10m: [13] } };
  const [h] = combinarHoras(mar, viento);
  assert.equal(h.dirOla, 205);
  assert.equal(h.nivelMar, 0.7);
  assert.equal(h.rafagaKmh, 13);
});

// Serie real de Open-Meteo para Barranco del 2026-10-10 (nivel del mar, m, 00 a 23 h).
const NIVEL = [0.18, 0.32, 0.49, 0.65, 0.75, 0.77, 0.7, 0.56, 0.37, 0.19, 0.07, 0.03, 0.08, 0.21, 0.4, 0.6, 0.75, 0.82, 0.81, 0.72, 0.56, 0.38, 0.24, 0.16];
const serie = (fecha, niveles) => niveles.map((n, i) => ({ hora: `${fecha}T${String(i).padStart(2, '0')}:00`, nivelMar: n }));

test('mareasDelDia: pleamares y bajamares del día en orden', () => {
  assert.deepEqual(mareasDelDia(serie('2026-10-10', NIVEL), '2026-10-10'), [
    { tipo: 'pleamar', hora: 5, nivel: 0.77 },
    { tipo: 'bajamar', hora: 11, nivel: 0.03 },
    { tipo: 'pleamar', hora: 17, nivel: 0.82 },
  ]);
});

test('mareasDelDia: usa las horas vecinas de otros días para los extremos del borde', () => {
  const horas = [...serie('2026-10-09', [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.3]), ...serie('2026-10-10', [0.2, 0.4])];
  assert.deepEqual(mareasDelDia(horas, '2026-10-10'), [{ tipo: 'bajamar', hora: 0, nivel: 0.2 }]);
});

test('mareasDelDia: sin datos de nivel devuelve lista vacía', () => {
  assert.deepEqual(mareasDelDia(serie('2026-10-10', [null, null, null]), '2026-10-10'), []);
});

test('cargarMar: si Open-Meteo no responde en el plazo, falla con un mensaje claro', async () => {
  // AbortSignal.timeout no mantiene vivo el bucle de eventos (en Node 22 el runner cancelaba la prueba):
  // el fetch falso lo sostiene con su propio temporizador hasta que lo aborten.
  const colgado = (url, { signal }) => new Promise((_, rechazar) => {
    const sostener = setTimeout(() => {}, 5000);
    signal.addEventListener('abort', () => { clearTimeout(sostener); rechazar(signal.reason); });
  });
  await assert.rejects(() => cargarMar({ lat: 0, lon: 0 }, colgado, 30), /no respondió a tiempo/);
});

test('cargarMarVarias: una consulta por API para todas las playas, en orden', async () => {
  const urls = [];
  const hora = (v) => ({ hourly: { time: ['2026-11-25T08:00'], wave_height: [v], wind_speed_10m: [v * 10] } });
  const falso = async (url) => {
    urls.push(url);
    return { ok: true, json: async () => [hora(1), hora(2)] };
  };
  const r = await cargarMarVarias([{ lat: -12.1, lon: -77 }, { lat: -12.3, lon: -76.8 }], falso);
  assert.equal(urls.length, 2);
  assert.match(urls[0], /latitude=-12\.1,-12\.3&longitude=-77,-76\.8/);
  assert.deepEqual(r.map((h) => [h[0].hs, h[0].vientoKmh]), [[1, 10], [2, 20]]);
});

test('cargarMarVarias: si faltan lugares en la respuesta, falla', async () => {
  const falso = async () => ({ ok: true, json: async () => ({ hourly: { time: [] } }) });
  await assert.rejects(() => cargarMarVarias([{ lat: 0, lon: 0 }, { lat: 1, lon: 1 }], falso), /1 lugares de 2/);
});

// Periodo pico (surf): consulta aparte al modelo ECMWF.
const dos = [{ lat: -12.3, lon: -76.8 }, { lat: -4.1, lon: -81 }];
const picoJson = (valores) => ({ hourly: { time: ['2026-10-09T06:00', '2026-10-09T07:00'], wave_peak_period: valores } });
const respuesta = (cuerpo, ok = true) => async () => ({ ok, status: ok ? 200 : 500, json: async () => cuerpo });

test('urlPico: modelo ECMWF y todas las playas en una consulta', () => {
  const u = urlPico(dos);
  assert.match(u, /models=ecmwf_wam025/);
  assert.match(u, /hourly=wave_peak_period/);
  assert.match(u, /latitude=-12\.3,-4\.1&longitude=-76\.8,-81/);
  assert.match(u, /timezone=America%2FLima/);
});

test('cargarPeriodoPico: por playa y en orden; sin valores null', async () => {
  const r = await cargarPeriodoPico(dos, respuesta([picoJson([13.1, null]), picoJson([null, null])]));
  assert.deepEqual(r, [{ '2026-10-09T06:00': 13.1 }, {}]);
  assert.deepEqual(await cargarPeriodoPico([dos[0]], respuesta(picoJson([12, 14]))), [{ '2026-10-09T06:00': 12, '2026-10-09T07:00': 14 }]);
});

test('cargarPeriodoPico: respuesta con error o incompleta rechaza', async () => {
  await assert.rejects(cargarPeriodoPico(dos, respuesta({}, false)), /500/);
  await assert.rejects(cargarPeriodoPico(dos, respuesta([picoJson([1, 2])])), /1 lugares de 2/);
});

test('unirPico: añade tpPico sin modificar la entrada', () => {
  const horas = [{ hora: '2026-10-09T06:00', tp: 9 }, { hora: '2026-10-09T07:00', tp: 9 }];
  assert.deepEqual(unirPico(horas, { '2026-10-09T06:00': 13 }).map((h) => h.tpPico), [13, null]);
  assert.deepEqual(unirPico(horas, undefined).map((h) => h.tpPico), [null, null]);
  assert.equal('tpPico' in horas[0], false);
});
