// La antigüedad de los precios se cuenta al abrir la app: si la VPS deja de leer Osinergmin, "hoy" no puede quedarse fijo.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { diasDePrecio, textoPrecio, lecturaAtrasada } from '../site/js/antiguedad-grifos.js';

const ms = (iso) => Date.parse(iso);

test('diasDePrecio: cuenta hasta el momento en que se mira, no hasta la lectura', () => {
  const g = { fecha: '2026-12-24', dias: 0 };
  assert.equal(diasDePrecio(g, ms('2026-12-24T18:15:00-05:00')), 0);
  assert.equal(diasDePrecio(g, ms('2026-12-25T20:00:00-05:00')), 1);
  assert.equal(diasDePrecio(g, ms('2026-12-28T09:00:00-05:00')), 4);
});

test('diasDePrecio: el día cambia a la medianoche de Lima, y un reloj atrasado no da negativos', () => {
  const g = { fecha: '2026-12-24' };
  assert.equal(diasDePrecio(g, ms('2026-12-24T23:59:00-05:00')), 0);
  assert.equal(diasDePrecio(g, ms('2026-12-25T00:01:00-05:00')), 1);
  assert.equal(diasDePrecio(g, ms('2026-12-20T12:00:00-05:00')), 0);
});

test('textoPrecio: hoy, ayer o hace cuántos días', () => {
  assert.deepEqual([0, 1, 4].map(textoPrecio), ['precio de hoy', 'precio de ayer', 'precio de hace 4 días']);
});

test('lecturaAtrasada: se lee cada 3 h; pasadas 6 h, algo falla', () => {
  const leido = '2026-12-24T23:15:01.570Z';
  assert.equal(lecturaAtrasada(leido, ms('2026-12-25T04:00:00Z')), false);
  assert.equal(lecturaAtrasada(leido, ms('2026-12-25T06:00:00Z')), true);
  assert.equal(lecturaAtrasada(undefined, ms('2026-12-25T06:00:00Z')), true);
});

test('la app usa la antigüedad calculada al abrir y avisa de una lectura atrasada', () => {
  const app = fs.readFileSync(new URL('../site/js/app.js', import.meta.url), 'utf8');
  assert.doesNotMatch(app, /g\.dias\b/);
  assert.match(app, /lecturaAtrasada\(grifos\.generadoEn, Date\.now\(\)\)/);
  assert.match(fs.readFileSync(new URL('../site/sw.js', import.meta.url), 'utf8'), /'\.\/js\/antiguedad-grifos\.js'/);
});
