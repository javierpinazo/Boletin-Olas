// Clima de la tarjeta cerrado: pocas líneas; lo completo se ve al abrirlo.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { lineaCorta } from '../site/js/clima-corto.js';

test('lineaCorta: UV, niebla y lluvia; la temperatura ya está en el recuadro "Aire" de la tarjeta', () => {
  const r = { temp: { min: 25, max: 28 }, uv: { valor: 9, etiqueta: 'muy alto' }, niebla: { tipo: 'Niebla', horas: [6, 7] }, sensacion: 34, lluvia: { mm: 0.6, horas: [6, 18] } };
  assert.equal(lineaCorta(r), 'UV 9 · Niebla · Lluvia 0,6 mm');
  assert.equal(lineaCorta({ ...r, niebla: null, lluvia: null }), 'UV 9');
  assert.equal(lineaCorta({ temp: { min: 25, max: 28 }, uv: null, niebla: null, sensacion: null, lluvia: null }), '');
});

const leer = (r) => fs.readFileSync(new URL(r, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

test('cerrado: el pronóstico va en una línea y las cifras dicen que son de modelo; abierto se lee completo', () => {
  const app = leer('../site/js/app.js');
  const clima = app.slice(app.indexOf('function climaPlaya(')).split('\n}\n')[0];
  const [cerrado, abierto] = clima.split("contenidoClima('avisos', r.playa)");
  assert.ok(cerrado.includes('text: `Modelo: ${corta}`'), 'cerrado');
  assert.ok(!cerrado.includes('text: `Modelo: ${linea}`') && abierto.includes('text: `Modelo: ${linea}`'), 'la línea larga, solo abierto');
  assert.match(app, /const AVISOS_CORTO = '⚠ Avisos de SENAMHI sin comprobar'/);
  const css = leer('../site/style.css');
  assert.match(css, /\.clima-dia \.clima-texto \{[^}]*text-overflow: ellipsis;/);
  assert.match(css, /\.clima-dia details\[open\] \.clima-texto \{ white-space: normal; \}/);
  assert.match(leer('../site/sw.js'), /'\.\/js\/clima-corto\.js'/);
});
