// Fallos encontrados en la revisión final del multideporte.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DEPORTES, KN } from '../site/js/sports.js';
import { evaluarHora, evaluarPlayaDia, estadoDia, colorSegunPerfil, numeroVelocidad } from '../site/js/score.js';
import { picoUtil } from '../site/js/pico.js';

const leer = (r) => fs.readFileSync(new URL(r, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const config = JSON.parse(leer('../site/config.json'));
const { playas } = JSON.parse(leer('../site/playas.json'));
const hora = (deporte, dato) => evaluarHora(
  { hora: '2026-10-09T10:00', hs: 0.4, tp: 8, vientoKmh: 8, dirViento: 240, rafagaKmh: 12, ...dato },
  { umbrales: { ...config.umbrales, ...DEPORTES[deporte].umbrales }, perfil: DEPORTES[deporte], nivelDhn: 'normal', estado: 'ok', orientacion: 240 },
);

test('Nado: las cifras y barras llevan el color del semáforo (viento de tierra no puede verse verde)', () => {
  const deTierra = hora('nado', { vientoKmh: 14, dirViento: 60 });
  assert.equal(colorSegunPerfil(DEPORTES.nado, [deTierra], ['viento'], 'verde'), 'amarillo');
  assert.equal(colorSegunPerfil(DEPORTES.nado, [deTierra], ['viento', 'rafagas'], 'verde'), 'amarillo');
  assert.equal(colorSegunPerfil(DEPORTES.nado, [hora('nado', { hs: 1.5 })], ['altura'], 'naranja'), 'rojo');
  assert.equal(colorSegunPerfil(DEPORTES.nado, [hora('nado', { hs: null })], ['altura'], 'verde'), 'neutro');
});

test('SUP: sus cifras y barras conservan el color de siempre', () => {
  assert.equal(colorSegunPerfil(DEPORTES.sup, [hora('sup', { vientoKmh: 14, dirViento: 60 })], ['viento'], 'verde'), 'verde');
});

test('app.js colorea cifras y barras según el perfil', () => {
  const app = leer('../site/js/app.js');
  assert.match(app, /colorSegunPerfil\(perfil\(\), base, \['viento'\], colorViento\(vientoMax, u\)\)/);
  assert.match(app, /colorSegunPerfil\(perfil\(\), \[d\], \['viento', 'rafagas'\], colorRafaga\(kmh, u\)\.color\)/);
});

test('SUP: sin datos de ola en ninguna playa, el titular se explica como antes', () => {
  const horas = [10, 11, 12].map((h) => ({ hora: `2026-10-09T${h}:00`, hs: null, tp: null, vientoKmh: 40, dirViento: 240, rafagaKmh: 30 }));
  const r = evaluarPlayaDia({ playa: playas.find((p) => p.id === 'punta-hermosa'), horasCrudas: horas, aviso: null, dhn: null, ahoraMs: 0, config });
  const d = estadoDia([r]);
  assert.equal(d.tipo, 'ninguna');
  assert.equal(d.causa, null);
  assert.equal(d.limitante, null);
});

test('en nudos se muestra un decimal: el número no puede contradecir el color', () => {
  assert.equal(numeroVelocidad(13.6 * KN, 'kn'), '13,6');
  assert.equal(numeroVelocidad(14 * KN, 'kn'), '14');
  assert.equal(numeroVelocidad(14.6, 'kmh'), '15');
  const r = hora('viento', { vientoKmh: 13.6 * KN }).razones.find((x) => x.factor === 'viento');
  assert.equal(r.texto, 'Viento de 13,6 nudos, falta viento');
  assert.match(leer('../site/js/app.js'), /const vel = \(kmh\) => numeroVelocidad\(kmh, perfil\(\)\.unidad\);/);
});

test('periodo pico vencido: solo se usa sin conexión, cuando todo el pronóstico es el guardado', () => {
  const datos = [{ x: 13 }];
  assert.equal(picoUtil({ datos, vencido: false }, false), datos);
  assert.equal(picoUtil({ datos, vencido: true }, true), datos);
  assert.equal(picoUtil({ datos, vencido: true }, false), null);
});

// El service worker renueva archivo por archivo: si app.js nuevo pidiera algo nuevo a un mar.js guardado, la
// página quedaría en blanco. Las funciones nuevas van en un archivo nuevo.
test('actualización a medias: app.js no pide exportaciones nuevas a archivos que ya existían', () => {
  assert.doesNotMatch(leer('../site/js/mar.js'), /PeriodoPico|unirPico|urlPico/);
  assert.match(leer('../site/js/app.js'), /import \{ cargarPeriodoPico, unirPico, picoUtil \} from '\.\/pico\.js';/);
  assert.match(leer('../site/sw.js'), /'\.\/js\/pico\.js'/);
});

test('compartir: el enlace dice siempre el deporte, también en SUP', () => {
  assert.match(leer('../site/js/app.js'), /url: `\$\{location\.origin\}\/#\$\{id\}`/);
});

test('fuera de SUP no quedan textos de remo ni se ofrece registrar', () => {
  assert.doesNotMatch(leer('../site/js/selector.js'), /donde remas/);
  assert.match(leer('../site/js/app.js'), /perfil\(\)\.registro \? 'Detalle por hora y registro' : 'Detalle por hora'/);
});
