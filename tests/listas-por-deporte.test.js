// Cada deporte tiene sus playas sugeridas y su propia lista; la temperatura del mar es plegable.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DEPORTES, IDS } from '../site/js/sports.js';
import {
  CLAVE_MIS_PLAYAS, ORIGINALES, MAX_PLAYAS, leerMisPlayas, guardarMisPlayas, playasAVer, playasACargar,
} from '../site/js/mis-playas.js';

const leer = (r) => fs.readFileSync(new URL(r, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const { playas } = JSON.parse(leer('../site/playas.json'));
const catalogo = playas.map((p) => p.id);
const memoria = (inicial = {}) => {
  const m = new Map(Object.entries(inicial));
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
};

test('pestaña de remo: Paddle/kayak, que puede partirse en dos líneas tras la barra', () => {
  assert.equal(DEPORTES.sup.etiqueta, 'Paddle/​kayak');
  assert.match(leer('../site/style.css'), /\.deportes button \{[^}]*white-space: normal/);
  assert.doesNotMatch(leer('../site/js/app.js'), /SUP\/Kayak/);
});

test('cada deporte trae sus playas sugeridas, de Lima o Callao y del catálogo', () => {
  assert.deepEqual(DEPORTES.sup.playas, ORIGINALES);
  for (const id of IDS) {
    const lista = DEPORTES[id].playas;
    assert.ok(lista.length >= 3 && lista.length <= MAX_PLAYAS, id);
    for (const p of lista) assert.match(playas.find((x) => x.id === p)?.region ?? '', /^(Lima|Callao)$/, `${id}: ${p}`);
    if (id !== 'sup') assert.notDeepEqual(lista, ORIGINALES, id);
  }
});

test('quien ya tenía su lista la conserva en Paddle; los demás deportes empiezan con las sugeridas', () => {
  const a = memoria({ [CLAVE_MIS_PLAYAS]: '["mancora"]' });
  assert.deepEqual(leerMisPlayas(a, catalogo, 'sup'), ['mancora']);
  for (const id of ['surf', 'viento', 'buceo', 'nado']) {
    assert.deepEqual(leerMisPlayas(a, catalogo, id), [], id);
    assert.deepEqual(playasAVer([], DEPORTES[id].playas), DEPORTES[id].playas, id);
  }
});

test('la lista de un deporte no toca la de los demás', () => {
  const a = memoria();
  assert.equal(guardarMisPlayas(a, ['lobitos'], 'surf'), true);
  assert.equal(guardarMisPlayas(a, ['ilo'], 'buceo'), true);
  assert.deepEqual(leerMisPlayas(a, catalogo, 'surf'), ['lobitos']);
  assert.deepEqual(leerMisPlayas(a, catalogo, 'buceo'), ['ilo']);
  assert.deepEqual(leerMisPlayas(a, catalogo, 'sup'), []);
});

// Pedir de una vez el mar de todas las listas: cambiar de pestaña es inmediato y funciona sin conexión.
test('playasACargar: las de todas las listas, sin repetir y en orden estable', () => {
  const r = playasACargar({ sup: [], surf: ['lobitos'] }, DEPORTES);
  assert.equal(new Set(r).size, r.length);
  for (const p of [...ORIGINALES, 'lobitos', ...DEPORTES.buceo.playas]) assert.ok(r.includes(p), p);
  for (const p of DEPORTES.surf.playas.filter((x) => !r.includes(x))) assert.ok(!ORIGINALES.includes(p));
  assert.deepEqual(playasACargar({ surf: ['lobitos'], sup: [] }, DEPORTES), r);
});

test('app.js: lee, guarda y muestra la lista del deporte abierto', () => {
  const app = leer('../site/js/app.js');
  assert.match(app, /leerMisPlayas\(a, idsCatalogo, id\)/);
  assert.match(app, /guardarMisPlayas\(almacen\(\), ids, estado\.deporte\)/);
  assert.match(app, /playasACargar\(estado\.listas, DEPORTES\)/);
  assert.match(app, /ids: idsEnPanel\(\)/);
  assert.doesNotMatch(app, /Estás viendo playas de Lima y Callao/);
});

test('temperatura del mar: plegada de entrada, con lo importante a la vista', () => {
  const app = leer('../site/js/app.js');
  const bloque = app.slice(app.indexOf('function bloqueTemperatura()'), app.indexOf('const SVG ='));
  assert.match(bloque, /el\('details', estado\.tempAbierta \? \{ open: '' \} : \{\}/);
  assert.match(bloque, /class: 'temp-resumen'/);
  assert.match(bloque, /estado\.tempAbierta = plegable\.open/);
});
