import test from 'node:test';
import assert from 'node:assert/strict';
import { deporteDeHash, elegirDeporte, leerDeporte, guardarDeporte } from '../site/js/deporte.js';

const memoria = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
};

test('deporteDeHash: solo enlaces de deportes conocidos', () => {
  assert.equal(deporteDeHash('#surf'), 'surf');
  assert.equal(deporteDeHash('#sup'), 'sup');
  // #top lo usa la barra de marca para volver arriba.
  for (const h of ['#SURF', '#top', '#x', '', '#', '#__proto__', '#toString', undefined]) assert.equal(deporteDeHash(h), null, String(h));
});

test('elegirDeporte: enlace, si no el guardado, si no SUP', () => {
  assert.equal(elegirDeporte('#surf', 'viento'), 'surf');
  assert.equal(elegirDeporte('#top', 'viento'), 'viento');
  assert.equal(elegirDeporte('', 'basura'), 'sup');
  assert.equal(elegirDeporte('', null), 'sup');
});

test('el deporte elegido se guarda; sin almacenamiento no rompe', () => {
  const a = memoria();
  assert.equal(leerDeporte(a), null);
  assert.equal(guardarDeporte(a, 'buceo'), true);
  assert.equal(leerDeporte(a), 'buceo');
  const bloqueado = { getItem() { throw new Error('no'); }, setItem() { throw new Error('no'); } };
  for (const s of [undefined, bloqueado]) {
    assert.equal(leerDeporte(s), null);
    assert.equal(guardarDeporte(s, 'surf'), false);
  }
});
